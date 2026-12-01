-- Agrega el tipo de servicio y conserva la firma de clientes existentes.
ALTER TABLE public.viajes
  ADD COLUMN tipo_servicio TEXT
  CHECK (tipo_servicio IN ('normal', 'express'));

CREATE FUNCTION public.calcular_tarifa_viaje(p_distancia_km double precision, p_tipo_servicio text)
RETURNS numeric
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT LEAST(limites.maxima, round(base.importe *
    CASE WHEN p_tipo_servicio = 'express' THEN 1.30 ELSE 1.00 END, 2))
  FROM (
    SELECT
      COALESCE((SELECT tarifa_minima FROM public.configuracion_app WHERE id = 1), 3.00) AS minima,
      COALESCE((SELECT tarifa_maxima FROM public.configuracion_app WHERE id = 1), 100.00) AS maxima
  ) limites
  CROSS JOIN LATERAL (
    SELECT CASE WHEN p_distancia_km <= 1.0 THEN limites.minima
      ELSE round(limites.minima + (p_distancia_km - 1.0)::numeric, 1) END AS importe
  ) base;
$$;
REVOKE ALL ON FUNCTION public.calcular_tarifa_viaje(double precision, text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.cotizar_viaje(
  p_origen_lat double precision, p_origen_lng double precision,
  p_destino_lat double precision, p_destino_lng double precision, p_tipo_servicio text
)
RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_distancia double precision;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Usuario no autenticado' USING ERRCODE = '42501';
  END IF;
  IF (p_origen_lat BETWEEN -90 AND 90 AND p_destino_lat BETWEEN -90 AND 90
      AND p_origen_lng BETWEEN -180 AND 180 AND p_destino_lng BETWEEN -180 AND 180
      AND p_tipo_servicio IN ('normal', 'express')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Coordenadas o tipo de servicio inválidos';
  END IF;
  v_distancia := 6371 * acos(LEAST(1.0, GREATEST(-1.0,
    cos(radians(p_origen_lat)) * cos(radians(p_destino_lat)) *
    cos(radians(p_destino_lng) - radians(p_origen_lng)) +
    sin(radians(p_origen_lat)) * sin(radians(p_destino_lat))
  )));
  RETURN public.calcular_tarifa_viaje(v_distancia, p_tipo_servicio);
END;
$$;
REVOKE ALL ON FUNCTION public.cotizar_viaje(double precision, double precision, double precision, double precision, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cotizar_viaje(double precision, double precision, double precision, double precision, text) TO authenticated;

CREATE FUNCTION public.solicitar_viaje_con_servicio(
    p_origen_texto TEXT,
    p_destino_texto TEXT,
    p_origen_lat DOUBLE PRECISION,
    p_origen_lng DOUBLE PRECISION,
    p_destino_lat DOUBLE PRECISION,
    p_destino_lng DOUBLE PRECISION,
    p_metodo_pago TEXT,
    p_paga_con NUMERIC,
    p_tipo_servicio TEXT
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
    v_vuelto_estimado NUMERIC := NULL;
    v_viaje_existente UUID;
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
        OR p_tipo_servicio IS NULL OR p_tipo_servicio NOT IN ('normal', 'express')
        OR p_metodo_pago IS NULL OR p_metodo_pago NOT IN ('efectivo', 'yape', 'plin') THEN
        RAISE EXCEPTION 'Origen, destino o método de pago inválido';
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

    v_tarifa_calculada := public.calcular_tarifa_viaje(v_distancia_km, p_tipo_servicio);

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
        distancia_km, tarifa_estimada, metodo_pago, tipo_servicio,
        paga_con, vuelto_estimado, estado
    ) VALUES (
        v_pasajero_id, p_origen_texto, p_destino_texto,
        p_origen_lat, p_origen_lng, p_destino_lat, p_destino_lng,
        v_distancia_km, v_tarifa_calculada, p_metodo_pago, p_tipo_servicio,
        CASE WHEN p_metodo_pago = 'efectivo' THEN p_paga_con END,
        v_vuelto_estimado, 'buscando'::public.estado_viaje
    ) RETURNING id INTO v_viaje_id;

    RETURN jsonb_build_object(
        'success', true,
        'viaje_id', v_viaje_id,
        'distancia_km', v_distancia_km,
        'tarifa_estimada', v_tarifa_calculada,
        'tipo_servicio', p_tipo_servicio,
        'vuelto_estimado', v_vuelto_estimado
    );
END;
$$;

REVOKE ALL ON FUNCTION public.solicitar_viaje_con_servicio(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.solicitar_viaje_con_servicio(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, NUMERIC, TEXT) TO authenticated;
