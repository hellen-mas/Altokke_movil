-- Prepara el lote de recibos en una sola llamada de Data API desde Edge.
CREATE OR REPLACE FUNCTION public.preparar_recibos_push(
  p_fecha_disponible TIMESTAMPTZ,
  p_fecha_vencimiento TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_resultado JSONB;
BEGIN
  IF p_fecha_disponible IS NULL OR p_fecha_vencimiento IS NULL
    OR p_fecha_vencimiento >= p_fecha_disponible THEN
    RAISE EXCEPTION 'Ventana inválida para procesar recibos' USING ERRCODE = '22023';
  END IF;

  WITH vencidos AS (
    SELECT id
    FROM public.push_receipts
    WHERE estado = 'pendiente' AND creado_en < p_fecha_vencimiento
    ORDER BY creado_en, id
    LIMIT 1000
    FOR UPDATE SKIP LOCKED
  ), expirados AS (
    UPDATE public.push_receipts r
    SET estado = 'error',
        codigo_error = 'ReceiptExpired',
        mensaje_error = 'El recibo no pudo consultarse dentro del periodo de disponibilidad de Expo.',
        consultado_en = now()
    FROM vencidos v
    WHERE r.id = v.id
      AND r.estado = 'pendiente'
    RETURNING r.id
  ), pendientes AS (
    SELECT id, ticket_id, push_token_id, creado_en
    FROM public.push_receipts
    WHERE estado = 'pendiente'
      AND creado_en BETWEEN p_fecha_vencimiento AND p_fecha_disponible
    ORDER BY creado_en, id
    LIMIT 1000
  )
  SELECT jsonb_build_object(
    'vencidos', (SELECT count(*) FROM expirados),
    'pendientes', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object('id', id, 'ticket_id', ticket_id, 'push_token_id', push_token_id)
        ORDER BY creado_en, id
      )
      FROM pendientes
    ), '[]'::jsonb)
  ) INTO v_resultado;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.preparar_recibos_push(TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preparar_recibos_push(TIMESTAMPTZ, TIMESTAMPTZ)
  TO service_role;

-- Persiste el resultado de Expo por lote y solo cambia filas aún pendientes.
CREATE OR REPLACE FUNCTION public.aplicar_resultados_recibos_push(p_resultados JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_resultado JSONB;
BEGIN
  IF jsonb_typeof(p_resultados) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Resultados de recibos inválidos' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_resultados) > 1000 THEN
    RAISE EXCEPTION 'El lote de recibos supera el máximo' USING ERRCODE = '22023';
  END IF;

  WITH resultados AS (
    SELECT *
    FROM jsonb_to_recordset(p_resultados)
      AS d(id UUID, estado TEXT, codigo_error TEXT, mensaje_error TEXT)
  ), bloqueados AS (
    SELECT r.id, d.estado, d.codigo_error, d.mensaje_error
    FROM public.push_receipts r
    JOIN resultados d ON d.id = r.id
    WHERE r.estado = 'pendiente' AND d.estado IN ('ok', 'error')
    ORDER BY r.id
    FOR UPDATE OF r
  ), aplicados AS (
    UPDATE public.push_receipts r
    SET estado = d.estado,
        codigo_error = nullif(d.codigo_error, ''),
        mensaje_error = nullif(d.mensaje_error, ''),
        consultado_en = now()
    FROM bloqueados d
    WHERE r.id = d.id
    RETURNING r.estado, r.codigo_error, r.push_token_id
  )
  SELECT jsonb_build_object(
    'actualizados', count(*) FILTER (WHERE estado = 'ok'),
    'errores', count(*) FILTER (WHERE estado = 'error'),
    'tokens_invalidos', coalesce(
      jsonb_agg(DISTINCT push_token_id) FILTER (
        WHERE estado = 'error' AND codigo_error = 'DeviceNotRegistered' AND push_token_id IS NOT NULL
      ), '[]'::jsonb
    )
  ) INTO v_resultado
  FROM aplicados;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.aplicar_resultados_recibos_push(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_resultados_recibos_push(JSONB) TO service_role;

-- Actualiza el cron también en instalaciones que ya aplicaron la migración anterior.
DO $migration$
DECLARE
  v_job_id BIGINT;
  v_comando TEXT := $job$
        DO $push$
        DECLARE
          v_project_url TEXT;
          v_secret TEXT;
          v_service_role_key TEXT;
          v_headers JSONB;
        BEGIN
          -- Incluye tanto los recibos consultables como los vencidos.
          IF NOT EXISTS (
            SELECT 1 FROM public.push_receipts
            WHERE estado = 'pendiente'
              AND creado_en <= now() - interval '15 minutes'
          ) THEN
            RETURN;
          END IF;

          SELECT
            max(decrypted_secret) FILTER (WHERE name = 'altokke_project_url'),
            max(decrypted_secret) FILTER (WHERE name = 'altokke_approval_webhook_secret'),
            max(decrypted_secret) FILTER (WHERE name = 'altokke_service_role_key')
          INTO v_project_url, v_secret, v_service_role_key
          FROM vault.decrypted_secrets
          WHERE name IN ('altokke_project_url', 'altokke_approval_webhook_secret', 'altokke_service_role_key');

          IF nullif(btrim(v_project_url), '') IS NULL OR nullif(btrim(v_secret), '') IS NULL THEN
            RAISE EXCEPTION 'Falta configurar la URL o el secreto del cron de recibos push en Vault';
          END IF;

          v_headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-webhook-secret', v_secret
          );

          IF nullif(btrim(v_service_role_key), '') IS NOT NULL
             AND btrim(v_service_role_key) LIKE '%.%.%' THEN
            v_headers := v_headers || jsonb_build_object('Authorization', 'Bearer ' || btrim(v_service_role_key));
          END IF;

          PERFORM net.http_post(
            url := rtrim(v_project_url, '/') || '/functions/v1/procesar-push-receipts',
            headers := v_headers,
            body := '{}'::jsonb,
            timeout_milliseconds := 60000
          );
        END;
        $push$;
    $job$;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    RETURN;
  END IF;

  SELECT jobid INTO v_job_id
  FROM cron.job
  WHERE jobname = 'altokke-procesar-push-receipts';

  IF v_job_id IS NULL THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'cron'
      AND p.proname = 'alter_job'
  ) THEN
    PERFORM cron.alter_job(v_job_id, command := v_comando);
  ELSE
    PERFORM cron.unschedule(v_job_id);
    PERFORM cron.schedule('altokke-procesar-push-receipts', '*/5 * * * *', v_comando);
  END IF;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
