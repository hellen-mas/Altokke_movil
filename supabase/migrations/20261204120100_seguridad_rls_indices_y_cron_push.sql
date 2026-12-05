-- Reconcilia grants/RLS, agrega índices validados por planes y corrige autenticación del cron push.

-- 1. Asegurar columnas desplegadas en instalaciones limpias.
ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS email TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_email
  ON public.usuarios (email)
  WHERE email IS NOT NULL;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rol public.rol_usuario;
  v_fecha DATE;
  v_foto TEXT;
BEGIN
  v_rol := CASE
    WHEN new.raw_user_meta_data->>'rol' = 'conductor'
      THEN 'conductor'::public.rol_usuario
    ELSE 'pasajero'::public.rol_usuario
  END;

  BEGIN
    v_fecha := NULLIF(new.raw_user_meta_data->>'fecha_nacimiento', '')::date;
  EXCEPTION WHEN OTHERS THEN
    v_fecha := NULL;
  END;

  v_foto := coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture');

  INSERT INTO public.usuarios (
    id, email, rol, nombre, apellidos, telefono, dni, fecha_nacimiento, avatar_url, foto_url
  )
  VALUES (
    new.id,
    new.email,
    v_rol,
    coalesce(nullif(new.raw_user_meta_data->>'nombre', ''), new.raw_user_meta_data->>'full_name', 'Usuario'),
    coalesce(new.raw_user_meta_data->>'apellidos', ''),
    coalesce(nullif(new.raw_user_meta_data->>'telefono', ''), 'Sin numero - ' || new.id),
    nullif(trim(new.raw_user_meta_data->>'dni'), ''),
    v_fecha,
    v_foto,
    v_foto
  )
  ON CONFLICT (id) DO NOTHING;

  IF v_rol = 'conductor' THEN
    INSERT INTO public.conductores_perfil (usuario_id, estado)
    VALUES (new.id, 'pendiente')
    ON CONFLICT (usuario_id) DO NOTHING;
  ELSE
    INSERT INTO public.pasajeros_perfil (usuario_id)
    VALUES (new.id)
    ON CONFLICT (usuario_id) DO NOTHING;
  END IF;

  RETURN new;
END;
$$;

ALTER TABLE public.viajes
  ADD COLUMN IF NOT EXISTS iniciado_en TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS fin_viaje TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS comision_altokke NUMERIC(10,2) NOT NULL DEFAULT 0;

ALTER TABLE public.conductores_perfil
  ADD COLUMN IF NOT EXISTS pantalla_aprobacion_vista BOOLEAN NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class cls ON cls.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = cls.relnamespace
    WHERE n.nspname = 'public'
      AND cls.relname = 'reclamaciones_libro'
      AND c.conname = 'chk_reclamaciones_monto_no_negativo'
  ) THEN
    ALTER TABLE public.reclamaciones_libro
      ADD CONSTRAINT chk_reclamaciones_monto_no_negativo
      CHECK (monto_reclamado BETWEEN 0 AND 99999999.99) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.reclamaciones_libro
    WHERE monto_reclamado NOT BETWEEN 0 AND 99999999.99
  ) THEN
    ALTER TABLE public.reclamaciones_libro
      VALIDATE CONSTRAINT chk_reclamaciones_monto_no_negativo;
  END IF;
END $$;

-- 2. Reconciliar grants efectivos por rol sin romper contratos de la app.
REVOKE ALL ON public.configuracion_app FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.configuracion_app TO authenticated;
DROP POLICY IF EXISTS "Lectura publica configuracion_app" ON public.configuracion_app;
DROP POLICY IF EXISTS "Admin gestiona configuracion_app" ON public.configuracion_app;
CREATE POLICY "Admin gestiona configuracion_app"
  ON public.configuracion_app FOR ALL TO authenticated
  USING ((SELECT public.es_admin_kyc()))
  WITH CHECK ((SELECT public.es_admin_kyc()));
GRANT ALL ON public.configuracion_app TO service_role;

REVOKE ALL ON public.billetera_movimientos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.billetera_movimientos TO authenticated;
GRANT ALL ON public.billetera_movimientos TO service_role;

REVOKE ALL ON public.destinos_frecuentes, public.push_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.destinos_frecuentes, public.push_tokens TO authenticated;
GRANT ALL ON public.destinos_frecuentes, public.push_tokens TO service_role;

REVOKE ALL ON public.contraofertas_viaje FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.contraofertas_viaje TO authenticated;
GRANT ALL ON public.contraofertas_viaje TO service_role;

REVOKE ALL ON public.reclamaciones_libro FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.reclamaciones_libro TO authenticated;
GRANT ALL ON public.reclamaciones_libro TO service_role;

DO $$
BEGIN
  IF to_regclass('public.solicitudes_eliminacion_cuenta') IS NOT NULL THEN
    REVOKE ALL ON public.solicitudes_eliminacion_cuenta FROM PUBLIC, anon, authenticated;
    GRANT INSERT ON public.solicitudes_eliminacion_cuenta TO anon, authenticated;
    GRANT SELECT ON public.solicitudes_eliminacion_cuenta TO authenticated;
    GRANT ALL ON public.solicitudes_eliminacion_cuenta TO service_role;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'procesar_transaccion_billetera'
  ) THEN
    REVOKE ALL ON FUNCTION public.procesar_transaccion_billetera(UUID, public.tipo_transaccion, NUMERIC, UUID)
      FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.procesar_transaccion_billetera(UUID, public.tipo_transaccion, NUMERIC, UUID)
      TO service_role;
  END IF;
END $$;

-- Eliminar sobrecargas históricas obsoletas de solicitar_viaje para evitar ambigüedad PGRST203.
DROP FUNCTION IF EXISTS public.solicitar_viaje(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.solicitar_viaje(TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, NUMERIC);

-- Restringir ejecución directa de funciones trigger internas para anon.
DO $$
DECLARE
  fn_name TEXT;
BEGIN
  FOREACH fn_name IN ARRAY ARRAY[
    'fn_actualizar_timestamp_viaje',
    'habilitar_cobro_al_finalizar_viaje',
    'sincronizar_avatar_usuario',
    'validar_cuenta_viaje'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = fn_name
    ) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.%I() FROM PUBLIC, anon;', fn_name);
    END IF;
  END LOOP;
END $$;

-- 3. Optimizar políticas RLS con (SELECT auth.uid()) y exigir MFA admin en reclamaciones.
DROP POLICY IF EXISTS "billetera_movimientos_select_conductor" ON public.billetera_movimientos;
CREATE POLICY "billetera_movimientos_select_conductor"
  ON public.billetera_movimientos FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = conductor_id);

DROP POLICY IF EXISTS "destinos_frecuentes_select_propio" ON public.destinos_frecuentes;
CREATE POLICY "destinos_frecuentes_select_propio"
  ON public.destinos_frecuentes FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS "destinos_frecuentes_insert_propio" ON public.destinos_frecuentes;
CREATE POLICY "destinos_frecuentes_insert_propio"
  ON public.destinos_frecuentes FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS "destinos_frecuentes_update_propio" ON public.destinos_frecuentes;
CREATE POLICY "destinos_frecuentes_update_propio"
  ON public.destinos_frecuentes FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = usuario_id)
  WITH CHECK ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS "destinos_frecuentes_delete_propio" ON public.destinos_frecuentes;
CREATE POLICY "destinos_frecuentes_delete_propio"
  ON public.destinos_frecuentes FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS "push_tokens_select_propio" ON public.push_tokens;
CREATE POLICY "push_tokens_select_propio"
  ON public.push_tokens FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS "push_tokens_insert_propio" ON public.push_tokens;
CREATE POLICY "push_tokens_insert_propio"
  ON public.push_tokens FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS "push_tokens_update_propio" ON public.push_tokens;
CREATE POLICY "push_tokens_update_propio"
  ON public.push_tokens FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = usuario_id)
  WITH CHECK ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS "push_tokens_delete_propio" ON public.push_tokens;
CREATE POLICY "push_tokens_delete_propio"
  ON public.push_tokens FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS "Lectura de reclamaciones solo para admin" ON public.reclamaciones_libro;
DROP POLICY IF EXISTS "Actualizacion de reclamaciones solo para admin" ON public.reclamaciones_libro;
DROP POLICY IF EXISTS reclamaciones_admin_all ON public.reclamaciones_libro;
CREATE POLICY reclamaciones_admin_all ON public.reclamaciones_libro
  FOR ALL TO authenticated
  USING ((SELECT public.es_admin_kyc()))
  WITH CHECK ((SELECT public.es_admin_kyc()));

-- Retirar políticas permisivas duplicadas heredadas que anulaban en_linea o degradaban planes.
DROP POLICY IF EXISTS "Conductores ven sus propias contraofertas" ON public.contraofertas_viaje;
DROP POLICY IF EXISTS "Conductores activos insertan contraofertas" ON public.contraofertas_viaje;
DROP POLICY IF EXISTS "Pasajeros ven sus propios viajes" ON public.viajes;
DROP POLICY IF EXISTS "Conductores ven viajes asignados o buscando" ON public.viajes;
DROP POLICY IF EXISTS "Participantes ven mensajes del viaje" ON public.mensajes_viaje;
DROP POLICY IF EXISTS "Participantes envian mensajes al viaje" ON public.mensajes_viaje;
DROP POLICY IF EXISTS altokke_conductor_cuenta_activa ON public.conductores_perfil;

-- Actualizar políticas restrictivas de cuenta activa para evaluar auth.uid() una vez por sentencia.
DO $$
DECLARE
  tabla TEXT;
BEGIN
  FOREACH tabla IN ARRAY ARRAY[
    'usuarios', 'pasajeros_perfil', 'conductores_perfil',
    'vehiculos', 'documentos', 'mensajes_viaje', 'calificaciones'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS cuenta_activa_update ON public.%I', tabla);
    EXECUTE format(
      'CREATE POLICY cuenta_activa_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.cuenta_altokke_activa((SELECT auth.uid()))) WITH CHECK (public.cuenta_altokke_activa((SELECT auth.uid())))',
      tabla
    );
    EXECUTE format('DROP POLICY IF EXISTS cuenta_activa_insert ON public.%I', tabla);
    EXECUTE format(
      'CREATE POLICY cuenta_activa_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.cuenta_altokke_activa((SELECT auth.uid())))',
      tabla
    );
  END LOOP;

  FOREACH tabla IN ARRAY ARRAY[
    'viajes', 'mensajes_viaje', 'documentos', 'transacciones', 'calificaciones'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS cuenta_activa_select ON public.%I', tabla);
    EXECUTE format(
      'CREATE POLICY cuenta_activa_select ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (public.cuenta_altokke_activa((SELECT auth.uid())))',
      tabla
    );
  END LOOP;
END $$;

-- 4. Índices justificados por FK, unicidad de contraoferta pendiente y planes de historial/bolsa/subasta.
CREATE UNIQUE INDEX IF NOT EXISTS idx_contraoferta_activa_conductor
  ON public.contraofertas_viaje (viaje_id, conductor_id)
  WHERE estado = 'pendiente';

CREATE INDEX IF NOT EXISTS idx_viajes_pago_confirmado_por
  ON public.viajes (pago_confirmado_por);

CREATE INDEX IF NOT EXISTS idx_viajes_pasajero_creado
  ON public.viajes (pasajero_id, creado_en DESC);

CREATE INDEX IF NOT EXISTS idx_viajes_conductor_creado
  ON public.viajes (conductor_id, creado_en DESC)
  WHERE conductor_id IS NOT NULL;

DROP INDEX IF EXISTS public.idx_viajes_buscando_recientes;
CREATE INDEX idx_viajes_buscando_recientes
  ON public.viajes (creado_en DESC)
  WHERE estado = 'buscando' AND conductor_id IS NULL;

DROP INDEX IF EXISTS public.idx_contraofertas_viaje_estado;
CREATE INDEX idx_contraofertas_viaje_estado
  ON public.contraofertas_viaje (viaje_id, estado, expira_en);

-- 5. Reconciliar permisos de purga efímera y cron de recibos push con x-webhook-secret.
DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'purgar_datos_efimeros_altokke'
  ) THEN
    ALTER FUNCTION public.purgar_datos_efimeros_altokke() SET search_path = '';
    REVOKE ALL ON FUNCTION public.purgar_datos_efimeros_altokke() FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.purgar_datos_efimeros_altokke() TO service_role;
  END IF;
END;
$migration$;

DO $migration$
DECLARE
  v_job_id BIGINT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    FOR v_job_id IN
      SELECT jobid FROM cron.job WHERE jobname = 'altokke-procesar-push-receipts'
    LOOP
      PERFORM cron.unschedule(v_job_id);
    END LOOP;

    PERFORM cron.schedule(
      'altokke-procesar-push-receipts',
      '*/5 * * * *',
      $job$
        DO $push$
        DECLARE
          v_project_url TEXT;
          v_secret TEXT;
          v_service_role_key TEXT;
          v_headers JSONB;
        BEGIN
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
      $job$
    );
  END IF;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
