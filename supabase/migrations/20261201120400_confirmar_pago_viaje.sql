-- Los viajes históricos conservan un estado de pago desconocido.
ALTER TABLE public.viajes
  ADD COLUMN pago_estado text CHECK (pago_estado IN ('pendiente', 'recibido')),
  ADD COLUMN pago_confirmado_en timestamptz,
  ADD COLUMN pago_confirmado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.viajes ALTER COLUMN pago_estado SET DEFAULT 'pendiente';

-- Los viajes en curso al desplegar se incorporan al cobro cuando finalizan.
CREATE OR REPLACE FUNCTION public.habilitar_cobro_al_finalizar_viaje()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.pago_estado := 'pendiente';
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.habilitar_cobro_al_finalizar_viaje() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER tr_habilitar_cobro_al_finalizar_viaje
BEFORE UPDATE OF estado ON public.viajes
FOR EACH ROW
WHEN (
  OLD.pago_estado IS NULL
  AND NEW.pago_estado IS NULL
  AND OLD.estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
  AND NEW.estado = 'finalizado'
)
EXECUTE FUNCTION public.habilitar_cobro_al_finalizar_viaje();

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
    AND conductor_id = (SELECT auth.uid())
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no disponible para este conductor' USING ERRCODE = '42501';
  END IF;
  IF v_viaje.estado <> 'finalizado' THEN
    RAISE EXCEPTION 'El viaje debe estar finalizado antes de confirmar el pago';
  END IF;

  IF v_viaje.pago_estado = 'recibido' THEN
    RETURN jsonb_build_object('success', true, 'pago_estado', 'recibido', 'ya_confirmado', true);
  END IF;

  IF v_viaje.pago_estado IS DISTINCT FROM 'pendiente' THEN
    RAISE EXCEPTION 'El viaje no tiene un cobro pendiente';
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

    BEGIN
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

    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'No se pudo encolar el evento de viaje (SQLSTATE %)', SQLSTATE;
    END;
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.notificar_evento_viaje_webhook()
FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER tr_notificar_eventos_viaje
AFTER INSERT OR UPDATE OF estado, conductor_id, pago_estado
ON public.viajes
FOR EACH ROW
EXECUTE FUNCTION public.notificar_evento_viaje_webhook();
