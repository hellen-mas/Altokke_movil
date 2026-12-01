-- Los viajes históricos conservan un estado de pago desconocido.
ALTER TABLE public.viajes
  ADD COLUMN pago_estado text CHECK (pago_estado IN ('pendiente', 'recibido')),
  ADD COLUMN pago_confirmado_en timestamptz,
  ADD COLUMN pago_confirmado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.viajes ALTER COLUMN pago_estado SET DEFAULT 'pendiente';

CREATE OR REPLACE FUNCTION public.confirmar_pago_viaje(p_viaje_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_viaje public.viajes%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Usuario no autenticado' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_viaje
  FROM public.viajes
  WHERE id = p_viaje_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no encontrado';
  END IF;
  IF v_viaje.conductor_id IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'No estás autorizado para confirmar este pago' USING ERRCODE = '42501';
  END IF;
  IF v_viaje.estado <> 'finalizado' THEN
    RAISE EXCEPTION 'El viaje debe estar finalizado antes de confirmar el pago';
  END IF;

  IF v_viaje.pago_estado = 'recibido' THEN
    RETURN jsonb_build_object('success', true, 'pago_estado', 'recibido', 'ya_confirmado', true);
  END IF;

  UPDATE public.viajes
  SET pago_estado = 'recibido',
      pago_confirmado_en = now(),
      pago_confirmado_por = (SELECT auth.uid())
  WHERE id = p_viaje_id;

  RETURN jsonb_build_object('success', true, 'pago_estado', 'recibido', 'ya_confirmado', false);
END;
$$;
REVOKE ALL ON FUNCTION public.confirmar_pago_viaje(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_pago_viaje(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.notificar_evento_viaje_webhook()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_project_url TEXT;
    v_service_role_key TEXT;
    v_webhook_secret TEXT;
BEGIN
    -- Evitar notificaciones por actualizaciones sin cambios relevantes.
    IF TG_OP = 'UPDATE'
       AND NEW.estado IS NOT DISTINCT FROM OLD.estado
       AND NEW.conductor_id IS NOT DISTINCT FROM OLD.conductor_id
       AND NEW.pago_estado IS NOT DISTINCT FROM OLD.pago_estado THEN
        RETURN NEW;
    END IF;

    SELECT decrypted_secret INTO v_project_url
    FROM vault.decrypted_secrets
    WHERE name = 'altokke_project_url';

    SELECT decrypted_secret INTO v_service_role_key
    FROM vault.decrypted_secrets
    WHERE name = 'altokke_service_role_key';

    SELECT decrypted_secret INTO v_webhook_secret
    FROM vault.decrypted_secrets
    WHERE name = 'altokke_approval_webhook_secret';

    IF v_project_url IS NULL
       OR v_service_role_key IS NULL
       OR v_webhook_secret IS NULL THEN
        RAISE WARNING
            'No se pudo enviar el evento de viaje: faltan secretos en Vault.';
        RETURN NEW;
    END IF;

    PERFORM net.http_post(
        url := pg_catalog.rtrim(v_project_url, '/')
            || '/functions/v1/notificar-evento-viaje',

        headers := pg_catalog.jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || v_service_role_key,
            'x-webhook-secret', v_webhook_secret
        ),

        body := pg_catalog.jsonb_build_object(
            'type', TG_OP,
            'table', 'viajes',
            'schema', 'public',
            'record', pg_catalog.to_jsonb(NEW),
            'old_record',
                CASE
                    WHEN TG_OP = 'UPDATE'
                    THEN pg_catalog.to_jsonb(OLD)
                    ELSE NULL
                END
        ),

        timeout_milliseconds := 5000
    );

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.notificar_evento_viaje_webhook()
FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_notificar_eventos_viaje
ON public.viajes;

CREATE TRIGGER tr_notificar_eventos_viaje
AFTER INSERT OR UPDATE OF estado, conductor_id, pago_estado
ON public.viajes
FOR EACH ROW
EXECUTE FUNCTION public.notificar_evento_viaje_webhook();
