CREATE OR REPLACE FUNCTION public.notificar_calificacion_viaje_webhook()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_viaje public.viajes%ROWTYPE;
  v_url text;
  v_token text;
  v_secreto text;
BEGIN
  SELECT * INTO v_viaje FROM public.viajes WHERE id = NEW.viaje_id;
  IF NOT FOUND OR v_viaje.estado <> 'finalizado'
     OR NEW.autor_id IS DISTINCT FROM v_viaje.pasajero_id
     OR NEW.receptor_id IS DISTINCT FROM v_viaje.conductor_id THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT
      max(decrypted_secret) FILTER (WHERE name = 'altokke_project_url'),
      max(decrypted_secret) FILTER (WHERE name = 'altokke_service_role_key'),
      max(decrypted_secret) FILTER (WHERE name = 'altokke_approval_webhook_secret')
    INTO v_url, v_token, v_secreto
    FROM vault.decrypted_secrets
    WHERE name IN ('altokke_project_url', 'altokke_service_role_key', 'altokke_approval_webhook_secret');

    IF v_url IS NULL OR v_token IS NULL OR v_secreto IS NULL THEN
      RAISE WARNING 'Faltan secretos de Vault para notificar la calificación';
      RETURN NEW;
    END IF;

    PERFORM net.http_post(
      url := rtrim(v_url, '/') || '/functions/v1/notificar-evento-viaje',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_token,
        'x-webhook-secret', v_secreto
      ),
      body := jsonb_build_object(
        'schema', 'public', 'table', 'calificaciones', 'type', 'INSERT',
        'calificacion_id', NEW.id,
        'record', jsonb_build_object(
          'id', v_viaje.id, 'pasajero_id', v_viaje.pasajero_id,
          'conductor_id', v_viaje.conductor_id, 'estado', v_viaje.estado
        )
      ),
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'No se pudo encolar la calificación (SQLSTATE %)', SQLSTATE;
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notificar_calificacion_viaje_webhook() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER tr_notificar_calificacion_viaje
AFTER INSERT ON public.calificaciones
FOR EACH ROW EXECUTE FUNCTION public.notificar_calificacion_viaje_webhook();
