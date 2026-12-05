CREATE OR REPLACE FUNCTION public.aceptar_viaje(p_viaje_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_estado TEXT;
BEGIN
  SELECT estado::text INTO v_estado
  FROM public.conductores_perfil
  WHERE usuario_id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR v_estado IS DISTINCT FROM 'aprobado' THEN
    RAISE EXCEPTION 'Conductor no autorizado' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.viajes WHERE id = p_viaje_id AND conductor_id = v_uid
      AND estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')) THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.viajes WHERE conductor_id = v_uid
      AND estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')) THEN
    RAISE EXCEPTION 'Ya tienes un viaje activo';
  END IF;

  UPDATE public.viajes
  SET conductor_id = v_uid, estado = 'aceptado', aceptado_en = now(), actualizado_en = now()
  WHERE id = p_viaje_id AND estado = 'buscando' AND conductor_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud no disponible'; END IF;

  UPDATE public.contraofertas_viaje
  SET estado = 'rechazada', actualizado_en = now()
  WHERE viaje_id = p_viaje_id AND estado = 'pendiente';
END $$;

REVOKE ALL ON FUNCTION public.aceptar_viaje(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aceptar_viaje(UUID) TO authenticated;

DROP FUNCTION IF EXISTS public.finalizar_viaje(UUID);
CREATE OR REPLACE FUNCTION public.finalizar_viaje(p_viaje_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  PERFORM 1 FROM public.conductores_perfil WHERE usuario_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conductor no autorizado' USING ERRCODE = '42501'; END IF;

  UPDATE public.viajes
  SET estado = 'finalizado', tarifa_final = coalesce(tarifa_final, tarifa_estimada),
      finalizado_en = now(), actualizado_en = now()
  WHERE id = p_viaje_id AND conductor_id = v_uid AND estado = 'en_viaje';

  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.viajes WHERE id = p_viaje_id
        AND conductor_id = v_uid AND estado = 'finalizado') THEN
      RETURN;
    END IF;
    RAISE EXCEPTION 'Solo puedes finalizar un viaje en curso asignado a tu cuenta';
  END IF;

  UPDATE public.conductores_perfil
  SET viajes_completados = coalesce(viajes_completados, 0) + 1
  WHERE usuario_id = v_uid;
END $$;

REVOKE ALL ON FUNCTION public.finalizar_viaje(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalizar_viaje(UUID) TO authenticated;

DO $$
DECLARE
  v_tabla TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tabla IN ARRAY ARRAY['contraofertas_viaje', 'mensajes_viaje', 'conductores_perfil']
    LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_publication_tables
          WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tabla) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tabla);
      END IF;
    END LOOP;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.seleccionar_oferta_viaje(p_oferta_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_usuario_id UUID;
    v_oferta RECORD;
    v_viaje RECORD;
    v_nuevo_vuelto NUMERIC(10,2) := NULL;
    v_paga_con NUMERIC(10,2);
    v_conductor_estado TEXT;
BEGIN
    v_usuario_id := (SELECT auth.uid());
    IF v_usuario_id IS NULL THEN
        RAISE EXCEPTION 'No autenticado' USING ERRCODE = '42501';
    END IF;

    -- Bloquear primero al conductor y el viaje, en el mismo orden que aceptar_viaje.
    SELECT * INTO v_oferta
    FROM public.contraofertas_viaje
    WHERE id = p_oferta_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Oferta no encontrada';
    END IF;

    -- Validar que el conductor esté registrado y aprobado
    SELECT estado::text INTO v_conductor_estado
    FROM public.conductores_perfil
    WHERE usuario_id = v_oferta.conductor_id
    FOR UPDATE;

    IF NOT FOUND OR v_conductor_estado != 'aprobado' THEN
        RAISE EXCEPTION 'El conductor de la oferta no se encuentra habilitado o aprobado';
    END IF;

    -- 2. Candado pesimista sobre el viaje para evitar asignación múltiple concurrente
    SELECT * INTO v_viaje
    FROM public.viajes
    WHERE id = v_oferta.viaje_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Viaje no encontrado';
    END IF;

    -- Verificar que el invocador sea el pasajero titular
    IF v_viaje.pasajero_id != v_usuario_id THEN
        RAISE EXCEPTION 'No tienes autorización para aceptar ofertas en este viaje' USING ERRCODE = '42501';
    END IF;

    -- Validar que el viaje aún no haya sido tomado
    IF v_viaje.estado IS NULL OR v_viaje.estado::text NOT IN ('buscando', 'solicitado') OR v_viaje.conductor_id IS NOT NULL THEN
        RAISE EXCEPTION 'El viaje ya fue aceptado o asignado a otro conductor';
    END IF;

    IF EXISTS (SELECT 1 FROM public.viajes WHERE conductor_id = v_oferta.conductor_id
        AND estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')) THEN
        RAISE EXCEPTION 'El conductor de la oferta ya tiene un viaje activo';
    END IF;

    SELECT * INTO v_oferta FROM public.contraofertas_viaje WHERE id = p_oferta_id FOR UPDATE;
    IF NOT FOUND OR v_oferta.estado <> 'pendiente' THEN
        RAISE EXCEPTION 'La oferta seleccionada ya no está disponible';
    END IF;
    IF clock_timestamp() >= v_oferta.expira_en THEN
        RAISE EXCEPTION 'La contraoferta ha expirado';
    END IF;

    -- 3. Recálculo atómico de Vuelto Inteligente con la nueva tarifa acordada
    v_paga_con := v_viaje.paga_con;
    IF v_paga_con IS NOT NULL THEN
        IF v_paga_con >= v_oferta.tarifa_ofertada THEN
            v_nuevo_vuelto := ROUND((v_paga_con - v_oferta.tarifa_ofertada)::numeric, 2);
        ELSE
            v_paga_con := v_oferta.tarifa_ofertada;
            v_nuevo_vuelto := 0.00;
        END IF;
    END IF;

    -- 4. Asignar el viaje al conductor ganador con el nuevo precio pactado y vuelto recalculado
    UPDATE public.viajes
    SET conductor_id = v_oferta.conductor_id,
        tarifa_final = v_oferta.tarifa_ofertada,
        tarifa_estimada = v_oferta.tarifa_ofertada,
        paga_con = v_paga_con,
        vuelto_estimado = v_nuevo_vuelto,
        estado = 'aceptado',
        aceptado_en = now(),
        actualizado_en = now()
    WHERE id = v_oferta.viaje_id;

    -- 5. Marcar la oferta ganadora como aceptada
    UPDATE public.contraofertas_viaje
    SET estado = 'aceptada',
        actualizado_en = now()
    WHERE id = p_oferta_id;

    -- 6. Descartar atómicamente el resto de ofertas concurrentes para este viaje
    UPDATE public.contraofertas_viaje
    SET estado = 'rechazada',
        actualizado_en = now()
    WHERE viaje_id = v_oferta.viaje_id
      AND id != p_oferta_id
      AND estado = 'pendiente';

    RETURN jsonb_build_object(
        'success', true,
        'viaje_id', v_oferta.viaje_id,
        'conductor_id', v_oferta.conductor_id,
        'tarifa_final', v_oferta.tarifa_ofertada,
        'paga_con', v_paga_con,
        'vuelto_estimado', v_nuevo_vuelto
    );
END;
$$;

REVOKE ALL ON FUNCTION public.seleccionar_oferta_viaje(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seleccionar_oferta_viaje(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.solicitar_viaje(
    p_origen_texto TEXT,
    p_destino_texto TEXT,
    p_origen_lat DOUBLE PRECISION,
    p_origen_lng DOUBLE PRECISION,
    p_destino_lat DOUBLE PRECISION,
    p_destino_lng DOUBLE PRECISION,
    p_metodo_pago TEXT DEFAULT 'efectivo',
    p_paga_con NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_pasajero_id UUID;
    v_viaje_id UUID;
    v_distancia_km DOUBLE PRECISION;
    v_tarifa_calculada NUMERIC;
    v_tarifa_minima NUMERIC := 3.00;
    v_tarifa_maxima NUMERIC := 100.00;
    v_vuelto_estimado NUMERIC := NULL;
    v_viaje_existente UUID;
    v_es_revisor BOOLEAN := false;
    v_user_email TEXT;
BEGIN
    v_pasajero_id := (SELECT auth.uid());
    IF v_pasajero_id IS NULL THEN
        RAISE EXCEPTION 'Usuario no autenticado' USING ERRCODE = '42501';
    END IF;

    -- Validar que la cuenta de usuario esté activa (no suspendida ni eliminada)
    PERFORM 1 FROM public.pasajeros_perfil WHERE usuario_id = v_pasajero_id FOR UPDATE;
    IF NOT FOUND OR NOT EXISTS (
        SELECT 1 FROM public.usuarios
        WHERE id = v_pasajero_id AND rol = 'pasajero' AND estado_cuenta = 'activo'
    ) THEN
        RAISE EXCEPTION 'Tu cuenta de usuario no está activa o se encuentra suspendida o eliminada' USING ERRCODE = '42501';
    END IF;

    IF p_origen_lat IS NULL OR p_origen_lng IS NULL OR p_destino_lat IS NULL OR p_destino_lng IS NULL THEN
        RAISE EXCEPTION 'Coordenadas geograficas no pueden ser nulas' USING ERRCODE = 'P0001';
    END IF;

    IF p_origen_lat NOT BETWEEN -90 AND 90 OR p_destino_lat NOT BETWEEN -90 AND 90
        OR p_origen_lng NOT BETWEEN -180 AND 180 OR p_destino_lng NOT BETWEEN -180 AND 180
        OR nullif(trim(p_origen_texto), '') IS NULL OR nullif(trim(p_destino_texto), '') IS NULL
        OR p_metodo_pago IS NULL OR p_metodo_pago NOT IN ('efectivo', 'yape', 'plin') THEN
        RAISE EXCEPTION 'Origen, destino o método de pago inválido';
    END IF;

    SELECT COALESCE(tarifa_minima, 3.00), COALESCE(tarifa_maxima, 100.00)
    INTO v_tarifa_minima, v_tarifa_maxima
    FROM public.configuracion_app
    WHERE id = 1;

    SELECT email INTO v_user_email FROM auth.users WHERE id = v_pasajero_id;

    -- Comprobación estricta de bypass contra configuracion_app o app_metadata (cero user_metadata manipulable)
    SELECT COALESCE(
      EXISTS (
        SELECT 1
        FROM public.configuracion_app cfg
        WHERE cfg.id = 1
          AND (
            (v_user_email IS NOT NULL AND v_user_email = ANY(ARRAY(SELECT jsonb_array_elements_text(cfg.cuentas_revisoras))))
            OR (COALESCE((SELECT auth.jwt() -> 'app_metadata' ->> 'es_revisor'), 'false'))::boolean = true
          )
      ),
      false
    ) INTO v_es_revisor;

    IF NOT v_es_revisor THEN
        IF (p_origen_lat NOT BETWEEN -5.75 AND -5.50) OR (p_origen_lng NOT BETWEEN -78.60 AND -78.40) THEN
            RAISE EXCEPTION 'Punto de recojo fuera del area de cobertura de Bagua' USING ERRCODE = 'P0001';
        END IF;

        IF (p_destino_lat NOT BETWEEN -5.75 AND -5.50) OR (p_destino_lng NOT BETWEEN -78.60 AND -78.40) THEN
            RAISE EXCEPTION 'Destino fuera del area de cobertura de Bagua' USING ERRCODE = 'P0001';
        END IF;
    END IF;

    SELECT id INTO v_viaje_existente
    FROM public.viajes
    WHERE pasajero_id = v_pasajero_id
      AND estado IN ('buscando', 'aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
    LIMIT 1;

    IF v_viaje_existente IS NOT NULL THEN
        RAISE EXCEPTION 'Ya tienes un viaje en curso o en busqueda' USING ERRCODE = '23505';
    END IF;

    v_distancia_km := 6371 * acos(
        LEAST(1.0, GREATEST(-1.0,
            cos(radians(p_origen_lat)) * cos(radians(p_destino_lat)) *
            cos(radians(p_destino_lng) - radians(p_origen_lng)) +
            sin(radians(p_origen_lat)) * sin(radians(p_destino_lat))
        ))
    );

    IF v_distancia_km IS NULL OR v_distancia_km < 0.05 THEN
        v_distancia_km := 0.5;
    END IF;

    IF v_distancia_km <= 1.0 THEN
        v_tarifa_calculada := v_tarifa_minima;
    ELSE
        v_tarifa_calculada := ROUND((v_tarifa_minima + (v_distancia_km - 1.0) * 1.00)::numeric, 1);
    END IF;

    IF v_tarifa_calculada > v_tarifa_maxima THEN
        v_tarifa_calculada := v_tarifa_maxima;
    END IF;

    IF p_metodo_pago = 'efectivo' AND p_paga_con IS NOT NULL THEN
        IF p_paga_con < v_tarifa_calculada THEN
            RAISE EXCEPTION 'El monto de pago no puede ser menor a la tarifa (S/ %)', v_tarifa_calculada USING ERRCODE = 'P0001';
        END IF;
        IF p_paga_con > 100.00 THEN
            RAISE EXCEPTION 'No se admiten billetes superiores a S/ 100 en mototaxi' USING ERRCODE = 'P0001';
        END IF;
        v_vuelto_estimado := ROUND((p_paga_con - v_tarifa_calculada)::numeric, 2);
    END IF;

    INSERT INTO public.viajes (
        pasajero_id, origen_texto, destino_texto,
        origen_lat, origen_lng, destino_lat, destino_lng,
        distancia_km, tarifa_estimada, metodo_pago,
        paga_con, vuelto_estimado, estado
    ) VALUES (
        v_pasajero_id, p_origen_texto, p_destino_texto,
        p_origen_lat, p_origen_lng, p_destino_lat, p_destino_lng,
        v_distancia_km, v_tarifa_calculada, p_metodo_pago,
        CASE WHEN p_metodo_pago = 'efectivo' THEN p_paga_con END,
        v_vuelto_estimado, 'buscando'::public.estado_viaje
    ) RETURNING id INTO v_viaje_id;

    RETURN jsonb_build_object(
        'success', true,
        'viaje_id', v_viaje_id,
        'distancia_km', v_distancia_km,
        'tarifa_estimada', v_tarifa_calculada,
        'vuelto_estimado', v_vuelto_estimado
    );
END;
$$;

REVOKE ALL ON FUNCTION public.solicitar_viaje(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.solicitar_viaje(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, NUMERIC) TO authenticated;
