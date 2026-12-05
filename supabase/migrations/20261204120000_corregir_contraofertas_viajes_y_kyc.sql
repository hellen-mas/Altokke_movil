-- Corrige regresiones confirmadas en contraofertas, viajes, comisiones, KYC y funciones auxiliares.
-- Conserva las firmas, parámetros, tipos de retorno y permisos consumidos por la app móvil.

-- 1. Eliminar restricción histórica ausente en producción para permitir cierre de viajes con deuda de comisión.
ALTER TABLE public.conductores_perfil
  DROP CONSTRAINT IF EXISTS chk_saldo_no_negativo;

-- 2. Exigir saldo mínimo operativo al activar disponibilidad, manteniendo libre la desconexión en cierre.
CREATE OR REPLACE FUNCTION public.validar_disponibilidad_conductor()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_saldo_minimo NUMERIC(10,2);
BEGIN
  IF NEW.en_linea IS TRUE AND OLD.en_linea IS DISTINCT FROM TRUE THEN
    IF NEW.estado::TEXT IS DISTINCT FROM 'aprobado' THEN
      RAISE EXCEPTION 'Solo los conductores aprobados pueden conectarse.';
    END IF;

    SELECT saldo_minimo_operativo INTO v_saldo_minimo
    FROM public.configuracion_app
    WHERE id = 1;

    IF v_saldo_minimo IS NOT NULL AND COALESCE(NEW.saldo_billetera, 0) < v_saldo_minimo THEN
      RAISE EXCEPTION 'Tu saldo (S/ %) está por debajo del mínimo operativo (S/ %). Recarga tu billetera para conectarte.',
        COALESCE(NEW.saldo_billetera, 0), v_saldo_minimo;
    END IF;
  END IF;

  IF NEW.en_linea IS FALSE THEN
    IF EXISTS (
      SELECT 1
      FROM public.viajes v
      WHERE v.conductor_id = OLD.usuario_id
        AND v.estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
    ) THEN
      RAISE EXCEPTION 'No puedes desconectarte mientras tengas un viaje activo.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validar_disponibilidad_conductor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validar_disponibilidad_conductor() TO authenticated, service_role;

-- 3. Contraofertas: serializar por viaje antes del conteo y restaurar validaciones de entrada.
CREATE OR REPLACE FUNCTION public.crear_contraoferta(
  p_viaje_id UUID,
  p_tarifa NUMERIC,
  p_tiempo_llegada_min INT DEFAULT 3
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_conductor_id UUID := (SELECT auth.uid());
  v_conductor_estado TEXT;
  v_cuenta_estado TEXT;
  v_en_linea BOOLEAN;
  v_saldo NUMERIC(10,2);
  v_saldo_minimo NUMERIC(10,2);
  v_viaje_estado TEXT;
  v_tarifa_base NUMERIC(10,2);
  v_nueva_oferta_id UUID;
  v_piso_tarifa NUMERIC(10,2) := 2.50;
  v_techo_tarifa NUMERIC(10,2);
  v_conteo_pendientes INT;
  v_expira_en TIMESTAMPTZ := now() + INTERVAL '60 seconds';
BEGIN
  IF v_conductor_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado' USING ERRCODE = '42501';
  END IF;

  IF p_viaje_id IS NULL THEN
    RAISE EXCEPTION 'El identificador del viaje es obligatorio';
  END IF;

  IF p_tarifa IS NULL OR p_tarifa = 'NaN'::numeric
     OR p_tarifa <> round(p_tarifa, 2)
     OR coalesce(p_tiempo_llegada_min, 3) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'Monto o tiempo de llegada inválido';
  END IF;

  -- Orden de bloqueo global: conductores_perfil -> viajes (evita deadlocks con aceptar_viaje/seleccionar_oferta_viaje).
  SELECT cp.estado::text, cp.en_linea, COALESCE(cp.saldo_billetera, 0), u.estado_cuenta
  INTO v_conductor_estado, v_en_linea, v_saldo, v_cuenta_estado
  FROM public.conductores_perfil cp
  JOIN public.usuarios u ON u.id = cp.usuario_id
  WHERE cp.usuario_id = v_conductor_id
  FOR SHARE OF cp;

  IF NOT FOUND OR v_cuenta_estado IS DISTINCT FROM 'activo' THEN
    RAISE EXCEPTION 'Tu cuenta no está activa' USING ERRCODE = '42501';
  END IF;

  IF v_conductor_estado IS DISTINCT FROM 'aprobado' THEN
    RAISE EXCEPTION 'El conductor no está habilitado o no está aprobado';
  END IF;

  IF v_en_linea IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Debes conectarte para enviar contraofertas';
  END IF;

  SELECT saldo_minimo_operativo INTO v_saldo_minimo
  FROM public.configuracion_app WHERE id = 1;

  IF v_saldo_minimo IS NOT NULL AND v_saldo < v_saldo_minimo THEN
    RAISE EXCEPTION 'Tu saldo (S/ %) está por debajo del mínimo operativo (S/ %)', v_saldo, v_saldo_minimo;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.viajes
    WHERE conductor_id = v_conductor_id
      AND estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
  ) THEN
    RAISE EXCEPTION 'Ya tienes un viaje activo en curso';
  END IF;

  SELECT estado::text, tarifa_estimada
  INTO v_viaje_estado, v_tarifa_base
  FROM public.viajes
  WHERE id = p_viaje_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no encontrado';
  END IF;

  IF v_viaje_estado NOT IN ('buscando', 'solicitado') THEN
    RAISE EXCEPTION 'El viaje ya no está disponible para ofertas (estado actual: %)', v_viaje_estado;
  END IF;

  -- Bloqueo determinista antes de expirar ofertas vencidas del viaje bajo el mismo candado.
  PERFORM 1
  FROM public.contraofertas_viaje
  WHERE viaje_id = p_viaje_id
    AND estado = 'pendiente'
    AND expira_en <= now()
  ORDER BY id
  FOR UPDATE;

  UPDATE public.contraofertas_viaje
  SET estado = 'expirada',
      actualizado_en = now()
  WHERE viaje_id = p_viaje_id
    AND estado = 'pendiente'
    AND expira_en <= now();

  -- Permitir que un conductor con oferta vigente actualice su propuesta o reintente sin contar doble.
  SELECT count(*) INTO v_conteo_pendientes
  FROM public.contraofertas_viaje
  WHERE viaje_id = p_viaje_id
    AND estado = 'pendiente'
    AND expira_en > now()
    AND conductor_id <> v_conductor_id;

  IF v_conteo_pendientes >= 8 THEN
    RAISE EXCEPTION 'El viaje ha alcanzado el límite máximo de ofertas concurrentes';
  END IF;

  v_piso_tarifa := GREATEST(2.50, ROUND((COALESCE(v_tarifa_base, 3.50) * 0.70)::numeric, 2));
  v_techo_tarifa := ROUND((COALESCE(v_tarifa_base, 3.50) * 1.50)::numeric, 2);

  IF p_tarifa < v_piso_tarifa THEN
    RAISE EXCEPTION 'La tarifa mínima permitida para este viaje es S/ %', v_piso_tarifa;
  END IF;

  IF p_tarifa > v_techo_tarifa THEN
    RAISE EXCEPTION 'La tarifa máxima permitida para este viaje es S/ %', v_techo_tarifa;
  END IF;

  INSERT INTO public.contraofertas_viaje (
    viaje_id, conductor_id, tarifa_ofertada, tiempo_llegada_min, estado, expira_en
  ) VALUES (
    p_viaje_id, v_conductor_id, p_tarifa, COALESCE(p_tiempo_llegada_min, 3), 'pendiente', v_expira_en
  )
  ON CONFLICT (viaje_id, conductor_id) WHERE estado = 'pendiente'
  DO UPDATE SET
    tarifa_ofertada = EXCLUDED.tarifa_ofertada,
    tiempo_llegada_min = EXCLUDED.tiempo_llegada_min,
    expira_en = EXCLUDED.expira_en,
    actualizado_en = now()
  RETURNING id INTO v_nueva_oferta_id;

  RETURN jsonb_build_object(
    'success', true,
    'oferta_id', v_nueva_oferta_id,
    'viaje_id', p_viaje_id,
    'tarifa', p_tarifa,
    'expira_en', v_expira_en
  );
END;
$$;

REVOKE ALL ON FUNCTION public.crear_contraoferta(UUID, NUMERIC, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_contraoferta(UUID, NUMERIC, INT) TO authenticated;

-- 4. Selección de oferta: expirar otras ofertas del ganador, validar cuentas activas y limpiar cancelación previa.
CREATE OR REPLACE FUNCTION public.seleccionar_oferta_viaje(p_oferta_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_usuario_id UUID := (SELECT auth.uid());
  v_oferta RECORD;
  v_viaje RECORD;
  v_nuevo_vuelto NUMERIC(10,2) := NULL;
  v_paga_con NUMERIC(10,2);
  v_conductor_estado TEXT;
  v_conductor_cuenta TEXT;
  v_conductor_en_linea BOOLEAN;
  v_conductor_saldo NUMERIC(10,2);
  v_saldo_minimo NUMERIC(10,2);
BEGIN
  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE id = v_usuario_id AND estado_cuenta = 'activo'
  ) THEN
    RAISE EXCEPTION 'Tu cuenta no está activa' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_oferta
  FROM public.contraofertas_viaje
  WHERE id = p_oferta_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Oferta no encontrada';
  END IF;

  SELECT cp.estado::text, cp.en_linea, COALESCE(cp.saldo_billetera, 0), u.estado_cuenta
  INTO v_conductor_estado, v_conductor_en_linea, v_conductor_saldo, v_conductor_cuenta
  FROM public.conductores_perfil cp
  JOIN public.usuarios u ON u.id = cp.usuario_id
  WHERE cp.usuario_id = v_oferta.conductor_id
  FOR UPDATE OF cp;

  IF NOT FOUND OR v_conductor_estado <> 'aprobado' OR v_conductor_cuenta IS DISTINCT FROM 'activo' THEN
    RAISE EXCEPTION 'El conductor de la oferta no se encuentra habilitado o aprobado';
  END IF;

  IF v_conductor_en_linea IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'El conductor de la oferta ya no se encuentra disponible';
  END IF;

  SELECT saldo_minimo_operativo INTO v_saldo_minimo
  FROM public.configuracion_app WHERE id = 1;

  IF v_saldo_minimo IS NOT NULL AND v_conductor_saldo < v_saldo_minimo THEN
    RAISE EXCEPTION 'El conductor de la oferta no cumple el saldo mínimo operativo';
  END IF;

  SELECT * INTO v_viaje
  FROM public.viajes
  WHERE id = v_oferta.viaje_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no encontrado';
  END IF;

  IF v_viaje.pasajero_id <> v_usuario_id THEN
    RAISE EXCEPTION 'No tienes autorización para aceptar ofertas en este viaje' USING ERRCODE = '42501';
  END IF;

  IF v_viaje.estado IS NULL OR v_viaje.estado::text NOT IN ('buscando', 'solicitado') OR v_viaje.conductor_id IS NOT NULL THEN
    RAISE EXCEPTION 'El viaje ya fue aceptado o asignado a otro conductor';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.viajes
    WHERE conductor_id = v_oferta.conductor_id
      AND estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
  ) THEN
    RAISE EXCEPTION 'El conductor de la oferta ya tiene un viaje activo';
  END IF;

  -- Bloquear todas las ofertas afectadas en el mismo orden que las demás asignaciones.
  PERFORM 1
  FROM public.contraofertas_viaje
  WHERE estado = 'pendiente'
    AND (viaje_id = v_oferta.viaje_id OR conductor_id = v_oferta.conductor_id)
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO v_oferta FROM public.contraofertas_viaje WHERE id = p_oferta_id;
  IF NOT FOUND OR v_oferta.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'La oferta seleccionada ya no está disponible';
  END IF;
  IF clock_timestamp() >= v_oferta.expira_en THEN
    RAISE EXCEPTION 'La contraoferta ha expirado';
  END IF;

  v_paga_con := v_viaje.paga_con;
  IF v_paga_con IS NOT NULL THEN
    IF v_paga_con >= v_oferta.tarifa_ofertada THEN
      v_nuevo_vuelto := ROUND((v_paga_con - v_oferta.tarifa_ofertada)::numeric, 2);
    ELSE
      v_paga_con := v_oferta.tarifa_ofertada;
      v_nuevo_vuelto := 0.00;
    END IF;
  END IF;

  UPDATE public.viajes
  SET conductor_id = v_oferta.conductor_id,
      tarifa_final = v_oferta.tarifa_ofertada,
      tarifa_estimada = v_oferta.tarifa_ofertada,
      paga_con = v_paga_con,
      vuelto_estimado = v_nuevo_vuelto,
      estado = 'aceptado',
      motivo_cancelacion = NULL,
      cancelado_por = NULL,
      aceptado_en = now(),
      actualizado_en = now()
  WHERE id = v_oferta.viaje_id;

  UPDATE public.contraofertas_viaje
  SET estado = 'aceptada',
      actualizado_en = now()
  WHERE id = p_oferta_id;

  UPDATE public.contraofertas_viaje
  SET estado = 'rechazada',
      actualizado_en = now()
  WHERE viaje_id = v_oferta.viaje_id
    AND id <> p_oferta_id
    AND estado = 'pendiente';

  UPDATE public.contraofertas_viaje
  SET estado = 'expirada',
      actualizado_en = now()
  WHERE conductor_id = v_oferta.conductor_id
    AND id <> p_oferta_id
    AND estado = 'pendiente';

  RETURN jsonb_build_object(
    'success', true,
    'viaje_id', v_oferta.viaje_id,
    'conductor_id', v_oferta.conductor_id,
    'tarifa_final', v_oferta.tarifa_ofertada,
    'paga_con', v_paga_con,
    'vuelto_estimado', v_nuevo_vuelto,
    'estado', 'aceptado'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.seleccionar_oferta_viaje(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seleccionar_oferta_viaje(UUID) TO authenticated;

-- 5. Cancelación del pasajero: cerrar también contraofertas pendientes del viaje cancelado.
CREATE OR REPLACE FUNCTION public.cancelar_viaje_pasajero(
  p_viaje_id UUID,
  p_motivo TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_estado TEXT;
  v_motivo TEXT := NULLIF(trim(p_motivo), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada' USING ERRCODE = '42501';
  END IF;

  SELECT v.estado::TEXT
  INTO v_estado
  FROM public.viajes AS v
  WHERE v.id = p_viaje_id
    AND v.pasajero_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no encontrado o no pertenece al pasajero';
  END IF;

  IF v_estado NOT IN ('buscando', 'aceptado', 'en_camino_origen', 'esperando_pasajero') THEN
    RAISE EXCEPTION 'El viaje ya no se puede cancelar en el estado %', v_estado;
  END IF;

  UPDATE public.viajes AS v
  SET estado = 'cancelado_pasajero'::public.estado_viaje,
      motivo_cancelacion = v_motivo,
      cancelado_por = v_uid,
      actualizado_en = now()
  WHERE v.id = p_viaje_id;

  PERFORM 1
  FROM public.contraofertas_viaje
  WHERE viaje_id = p_viaje_id
    AND estado = 'pendiente'
  ORDER BY id
  FOR UPDATE;

  UPDATE public.contraofertas_viaje
  SET estado = 'cancelada',
      actualizado_en = now()
  WHERE viaje_id = p_viaje_id
    AND estado = 'pendiente';
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_viaje_pasajero(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_viaje_pasajero(UUID, TEXT) TO authenticated;

-- 6. Aceptar viaje: restaurar validación de cuenta activa, en_linea, saldo mínimo y limpiar cancelación previa.
CREATE OR REPLACE FUNCTION public.aceptar_viaje(p_viaje_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_estado TEXT;
  v_en_linea BOOLEAN;
  v_saldo NUMERIC(10,2);
  v_cuenta_estado TEXT;
  v_saldo_minimo NUMERIC(10,2);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesión requerida' USING ERRCODE = '42501';
  END IF;

  SELECT cp.estado::text, cp.en_linea, COALESCE(cp.saldo_billetera, 0), u.estado_cuenta
  INTO v_estado, v_en_linea, v_saldo, v_cuenta_estado
  FROM public.conductores_perfil cp
  JOIN public.usuarios u ON u.id = cp.usuario_id
  WHERE cp.usuario_id = v_uid
  FOR UPDATE OF cp;

  IF NOT FOUND OR v_cuenta_estado IS DISTINCT FROM 'activo' THEN
    RAISE EXCEPTION 'Tu cuenta no está activa' USING ERRCODE = '42501';
  END IF;

  IF v_estado IS DISTINCT FROM 'aprobado' THEN
    RAISE EXCEPTION 'Conductor no autorizado' USING ERRCODE = '42501';
  END IF;

  -- Idempotencia si el conductor ya tiene asignado este mismo viaje en curso.
  IF EXISTS (
    SELECT 1 FROM public.viajes
    WHERE id = p_viaje_id AND conductor_id = v_uid
      AND estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
  ) THEN
    RETURN;
  END IF;

  IF v_en_linea IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Debes conectarte para aceptar solicitudes';
  END IF;

  SELECT saldo_minimo_operativo INTO v_saldo_minimo
  FROM public.configuracion_app WHERE id = 1;

  IF v_saldo_minimo IS NOT NULL AND v_saldo < v_saldo_minimo THEN
    RAISE EXCEPTION 'Tu saldo (S/ %) está por debajo del mínimo operativo (S/ %)', v_saldo, v_saldo_minimo;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.viajes
    WHERE conductor_id = v_uid
      AND estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
  ) THEN
    RAISE EXCEPTION 'Ya tienes un viaje activo';
  END IF;

  UPDATE public.viajes
  SET conductor_id = v_uid,
      estado = 'aceptado',
      motivo_cancelacion = NULL,
      cancelado_por = NULL,
      aceptado_en = now(),
      actualizado_en = now()
  WHERE id = p_viaje_id AND estado = 'buscando' AND conductor_id IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitud no disponible';
  END IF;

  -- Bloqueo determinista de contraofertas del viaje y otras ofertas del conductor ganador.
  PERFORM 1
  FROM public.contraofertas_viaje
  WHERE estado = 'pendiente'
    AND (viaje_id = p_viaje_id OR conductor_id = v_uid)
  ORDER BY id
  FOR UPDATE;

  UPDATE public.contraofertas_viaje
  SET estado = 'rechazada',
      actualizado_en = now()
  WHERE viaje_id = p_viaje_id AND estado = 'pendiente';

  UPDATE public.contraofertas_viaje
  SET estado = 'expirada',
      actualizado_en = now()
  WHERE conductor_id = v_uid
    AND viaje_id <> p_viaje_id
    AND estado = 'pendiente';
END;
$$;

REVOKE ALL ON FUNCTION public.aceptar_viaje(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aceptar_viaje(UUID) TO authenticated;

-- 7. Finalizar viaje: conservar RETURNS void, persistir comision_altokke/fin_viaje y desconectar bajo mínimo.
CREATE OR REPLACE FUNCTION public.finalizar_viaje(p_viaje_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_conductor UUID := (SELECT auth.uid());
  v_viaje public.viajes%ROWTYPE;
  v_porcentaje NUMERIC;
  v_saldo_minimo NUMERIC;
  v_tarifa NUMERIC;
  v_comision NUMERIC(10,2);
  v_saldo_nuevo NUMERIC;
  v_movimiento_insertado INT := 0;
BEGIN
  IF v_conductor IS NULL THEN
    RAISE EXCEPTION 'Sesión requerida' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.conductores_perfil
  WHERE usuario_id = v_conductor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conductor no autorizado' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_viaje FROM public.viajes
  WHERE id = p_viaje_id AND conductor_id = v_conductor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no asignado a tu cuenta' USING ERRCODE = '42501';
  END IF;

  IF v_viaje.estado = 'finalizado' THEN
    RETURN;
  END IF;

  IF v_viaje.estado IS DISTINCT FROM 'en_viaje' THEN
    RAISE EXCEPTION 'Solo puedes finalizar un viaje en curso';
  END IF;

  SELECT comision_porcentaje, saldo_minimo_operativo
  INTO v_porcentaje, v_saldo_minimo
  FROM public.configuracion_app WHERE id = 1;

  IF v_porcentaje IS NULL OR v_porcentaje NOT BETWEEN 0 AND 100 OR v_saldo_minimo IS NULL THEN
    RAISE EXCEPTION 'Falta configurar la comisión o el saldo mínimo operativo';
  END IF;

  v_tarifa := coalesce(v_viaje.tarifa_final, v_viaje.tarifa_estimada);
  v_comision := round(v_tarifa * v_porcentaje / 100, 2);

  IF v_comision > 0 THEN
    INSERT INTO public.billetera_movimientos (
      conductor_id, viaje_id, monto, tipo, descripcion, referencia_pago, estado
    ) VALUES (
      v_conductor, p_viaje_id, v_comision, 'comision_viaje', 'Comisión de viaje Altokke',
      'VJ-' || p_viaje_id::text, 'completado'
    )
    ON CONFLICT (viaje_id) WHERE tipo = 'comision_viaje' AND viaje_id IS NOT NULL DO NOTHING;

    GET DIAGNOSTICS v_movimiento_insertado = ROW_COUNT;
  END IF;

  UPDATE public.conductores_perfil
  SET saldo_billetera = CASE
        WHEN v_comision > 0 AND v_movimiento_insertado = 0 THEN coalesce(saldo_billetera, 0)
        ELSE coalesce(saldo_billetera, 0) - v_comision
      END,
      viajes_completados = coalesce(viajes_completados, 0) + 1
  WHERE usuario_id = v_conductor
  RETURNING saldo_billetera INTO v_saldo_nuevo;

  UPDATE public.viajes
  SET estado = 'finalizado',
      tarifa_final = v_tarifa,
      comision_altokke = v_comision,
      finalizado_en = now(),
      fin_viaje = COALESCE(fin_viaje, now()),
      actualizado_en = now()
  WHERE id = p_viaje_id;

  -- El trigger de disponibilidad permite desconectarse aquí porque el viaje ya quedó finalizado.
  IF v_saldo_nuevo < v_saldo_minimo THEN
    UPDATE public.conductores_perfil
    SET en_linea = false
    WHERE usuario_id = v_conductor AND en_linea IS TRUE;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.finalizar_viaje(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalizar_viaje(UUID) TO authenticated;

-- 8. Confirmar pago: mantener rechazo a viajes históricos con pago_estado NULL y actualizar actualizado_en.
CREATE OR REPLACE FUNCTION public.confirmar_pago_viaje(p_viaje_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_viaje public.viajes%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuario no autenticado' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_viaje
  FROM public.viajes
  WHERE id = p_viaje_id
    AND conductor_id = v_uid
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
      pago_confirmado_por = v_uid,
      actualizado_en = now()
  WHERE id = p_viaje_id;

  RETURN jsonb_build_object('success', true, 'pago_estado', 'recibido', 'ya_confirmado', false);
END;
$$;

REVOKE ALL ON FUNCTION public.confirmar_pago_viaje(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_pago_viaje(UUID) TO authenticated;

-- 9. KYC: validar tamaño no vacío + coherencia extensión/MIME y restaurar subsanación/renovación/versionado.
CREATE OR REPLACE FUNCTION public.archivo_kyc_disponible(p_usuario UUID, p_ruta TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT split_part(p_ruta, '/', 1) = p_usuario::text
    AND EXISTS (
      SELECT 1
      FROM storage.objects
      WHERE bucket_id = 'documentos-conductores'
        AND name = p_ruta
        AND CASE WHEN metadata->>'size' ~ '^[0-9]{1,7}$'
          THEN (metadata->>'size')::integer BETWEEN 1 AND 5242880
          ELSE false
        END
        AND CASE metadata->>'mimetype'
          WHEN 'application/pdf' THEN p_ruta ~* '\.pdf$'
          WHEN 'image/jpeg' THEN p_ruta ~* '\.jpe?g$'
          WHEN 'image/png' THEN p_ruta ~* '\.png$'
          WHEN 'image/webp' THEN p_ruta ~* '\.webp$'
          ELSE false
        END
    );
$$;

REVOKE ALL ON FUNCTION public.archivo_kyc_disponible(UUID, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_documento_conductor(
  p_tipo public.tipo_documento,
  p_ruta TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_usuario UUID := (SELECT auth.uid());
  v_perfil public.estado_verificacion;
  v_actual public.documentos%ROWTYPE;
  v_hoy DATE := (now() AT TIME ZONE 'America/Lima')::date;
BEGIN
  IF NOT public.es_conductor_kyc() THEN
    RAISE EXCEPTION 'Cuenta de conductor activa requerida' USING ERRCODE = '42501';
  END IF;

  SELECT estado INTO v_perfil
  FROM public.conductores_perfil
  WHERE usuario_id = v_usuario
  FOR UPDATE;

  IF v_perfil IS NULL OR v_perfil = 'suspendido' THEN
    RAISE EXCEPTION 'La solicitud no permite registrar documentos';
  END IF;

  IF p_tipo IS NULL OR p_tipo::text NOT IN (
    'DNI_FRONTAL', 'DNI_POSTERIOR', 'SELFIE', 'LICENCIA', 'SOAT',
    'ANTECEDENTES', 'FOTO_VEHICULO', 'DOCUMENTO_ADICIONAL'
  ) THEN
    RAISE EXCEPTION 'Tipo de documento no permitido';
  END IF;

  IF p_ruta IS NULL
     OR p_ruta !~ '^[0-9a-f-]{36}/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|pdf)$'
     OR NOT coalesce(public.archivo_kyc_disponible(v_usuario, p_ruta), false) THEN
    RAISE EXCEPTION 'No se encontró un archivo válido en tu carpeta privada';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_usuario::text || ':' || p_tipo::text, 0)
  );

  SELECT * INTO v_actual
  FROM public.documentos
  WHERE usuario_id = v_usuario AND tipo = p_tipo
  ORDER BY fecha_subida DESC NULLS LAST, id DESC
  LIMIT 1;

  IF v_actual.url_archivo = p_ruta THEN
    IF v_actual.estado = 'rechazado'
       OR v_actual.fecha_vencimiento < v_hoy THEN
      RAISE EXCEPTION 'Adjunta un archivo diferente para reemplazar el documento';
    END IF;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.documentos
    WHERE usuario_id = v_usuario AND url_archivo = p_ruta
  ) THEN
    RAISE EXCEPTION 'El archivo ya fue usado en el expediente';
  END IF;

  IF v_actual.id IS NOT NULL
     AND v_actual.estado IS DISTINCT FROM 'rechazado'
     AND (v_actual.fecha_vencimiento IS NULL OR v_actual.fecha_vencimiento >= v_hoy) THEN
    RAISE EXCEPTION 'El documento actual sigue vigente o está en revisión';
  END IF;

  IF p_tipo::text IN ('DNI_FRONTAL', 'DNI_POSTERIOR', 'SELFIE', 'FOTO_VEHICULO')
     AND NOT EXISTS (
       SELECT 1 FROM storage.objects
       WHERE bucket_id = 'documentos-conductores'
         AND name = p_ruta
         AND metadata->>'mimetype' IN ('image/jpeg', 'image/png', 'image/webp')
     ) THEN
    RAISE EXCEPTION 'Este documento debe ser una imagen';
  END IF;

  INSERT INTO public.documentos (usuario_id, tipo, url_archivo, estado, fecha_subida)
  VALUES (v_usuario, p_tipo, p_ruta, 'pendiente', clock_timestamp());

  IF v_perfil = 'rechazado'
     OR (v_perfil = 'aprobado' AND p_tipo::text NOT IN ('FOTO_VEHICULO', 'DOCUMENTO_ADICIONAL')) THEN
    UPDATE public.conductores_perfil
    SET estado = 'pendiente',
        en_linea = false,
        pantalla_aprobacion_vista = false
    WHERE usuario_id = v_usuario;
  END IF;
END;
$$;

ALTER FUNCTION public.registrar_documento_conductor(public.tipo_documento, TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.registrar_documento_conductor(public.tipo_documento, TEXT)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.registrar_documento_conductor(public.tipo_documento, TEXT)
  TO authenticated, service_role;

-- 10. Proteger funciones auxiliares: is_admin, obtener_datos_viaje_conductor, completar_perfil_oauth, verificar_disponibilidad_cuenta, webhook aprobación.
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.obtener_datos_viaje_conductor(p_viaje_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_viaje RECORD;
  v_pasajero RECORD;
  v_primer_nombre TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesión requerida';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE id = v_uid AND estado_cuenta = 'activo'
  ) THEN
    RAISE EXCEPTION 'Tu cuenta no está activa' USING ERRCODE = '42501';
  END IF;

  SELECT
    vj.id, vj.pasajero_id, vj.conductor_id,
    vj.origen_texto, vj.origen_lat, vj.origen_lng,
    vj.destino_texto, vj.destino_lat, vj.destino_lng,
    vj.tarifa_estimada, vj.tarifa_final, vj.metodo_pago,
    vj.estado, vj.creado_en
  INTO v_viaje
  FROM public.viajes vj
  WHERE vj.id = p_viaje_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no encontrado';
  END IF;

  IF v_viaje.conductor_id IS DISTINCT FROM v_uid THEN
    IF NOT (
      v_viaje.estado = 'buscando'
      AND EXISTS (
        SELECT 1 FROM public.conductores_perfil
        WHERE usuario_id = v_uid AND estado = 'aprobado' AND en_linea IS TRUE
      )
    ) THEN
      RAISE EXCEPTION 'Acceso no autorizado a los datos del viaje';
    END IF;
  END IF;

  SELECT
    u.nombre,
    COALESCE(u.foto_url, u.avatar_url) AS avatar,
    COALESCE(p.calificacion_promedio, 5.0) AS calificacion
  INTO v_pasajero
  FROM public.usuarios u
  LEFT JOIN public.pasajeros_perfil p ON p.usuario_id = u.id
  WHERE u.id = v_viaje.pasajero_id;

  v_primer_nombre := split_part(COALESCE(v_pasajero.nombre, 'Pasajero'), ' ', 1);

  RETURN jsonb_build_object(
    'ok', true,
    'viaje_id', v_viaje.id,
    'pasajero_primer_nombre', v_primer_nombre,
    'pasajero_avatar', v_pasajero.avatar,
    'pasajero_calificacion', COALESCE(v_pasajero.calificacion, 5.0),
    'origen_texto', v_viaje.origen_texto,
    'origen_lat', v_viaje.origen_lat,
    'origen_lng', v_viaje.origen_lng,
    'destino_texto', v_viaje.destino_texto,
    'destino_lat', v_viaje.destino_lat,
    'destino_lng', v_viaje.destino_lng,
    'tarifa', COALESCE(v_viaje.tarifa_final, v_viaje.tarifa_estimada),
    'metodo_pago', v_viaje.metodo_pago,
    'estado', v_viaje.estado::text
  );
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_datos_viaje_conductor(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_datos_viaje_conductor(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.obtener_pasajero_viaje(p_viaje_id UUID)
RETURNS TABLE (
  nombre TEXT,
  apellidos TEXT,
  foto_url TEXT,
  telefono TEXT,
  calificacion NUMERIC,
  viajes_completados INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    u.nombre,
    u.apellidos,
    COALESCE(u.foto_url, u.avatar_url),
    CASE
      WHEN vj.conductor_id = (SELECT auth.uid())
       AND vj.estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
      THEN u.telefono
      ELSE NULL
    END AS telefono,
    COALESCE(p.calificacion_promedio, 5.0),
    0 AS viajes_completados
  FROM public.viajes vj
  JOIN public.pasajeros_perfil p ON p.usuario_id = vj.pasajero_id
  JOIN public.usuarios u ON u.id = p.usuario_id
  WHERE vj.id = p_viaje_id
    AND EXISTS (
      SELECT 1 FROM public.usuarios uc
      WHERE uc.id = (SELECT auth.uid()) AND uc.estado_cuenta = 'activo'
    )
    AND (
      vj.conductor_id = (SELECT auth.uid())
      OR (
        vj.estado = 'buscando'
        AND EXISTS (
          SELECT 1 FROM public.conductores_perfil cp
          WHERE cp.usuario_id = (SELECT auth.uid())
            AND cp.estado = 'aprobado'
            AND cp.en_linea IS TRUE
        )
      )
    )
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.obtener_pasajero_viaje(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_pasajero_viaje(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.completar_perfil_oauth(
  p_rol TEXT, p_nombre TEXT, p_apellidos TEXT, p_telefono TEXT,
  p_dni TEXT, p_fecha_nacimiento DATE DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_perfil public.usuarios%ROWTYPE;
BEGIN
  SELECT * INTO v_perfil FROM public.usuarios WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_perfil.estado_cuenta IS DISTINCT FROM 'activo' THEN
    RAISE EXCEPTION 'Cuenta no disponible' USING ERRCODE = '42501';
  END IF;

  IF p_rol IS NULL OR p_rol NOT IN ('conductor', 'pasajero') OR NOT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = v_uid
      AND (
        raw_app_meta_data->>'provider' IN ('google', 'apple')
        OR coalesce(raw_app_meta_data->'providers', '[]'::jsonb) ?| ARRAY['google', 'apple']
      )
  ) THEN
    RAISE EXCEPTION 'La cuenta no permite completar este perfil' USING ERRCODE = '42501';
  END IF;

  IF v_perfil.dni IS NOT NULL THEN
    IF v_perfil.dni = p_dni AND v_perfil.rol::text = p_rol THEN RETURN; END IF;
    RAISE EXCEPTION 'El perfil ya fue registrado' USING ERRCODE = '42501';
  END IF;

  IF v_perfil.rol IS DISTINCT FROM 'pasajero'::public.rol_usuario THEN
    RAISE EXCEPTION 'El perfil tiene un rol incompatible' USING ERRCODE = '42501';
  END IF;

  IF coalesce(p_dni, '') !~ '^[0-9]{8}$' OR coalesce(p_telefono, '') !~ '^9[0-9]{8}$'
     OR coalesce(length(trim(p_nombre)), 0) NOT BETWEEN 1 AND 120
     OR coalesce(length(trim(p_apellidos)), 0) NOT BETWEEN 1 AND 120
     OR (p_fecha_nacimiento IS NOT NULL AND p_fecha_nacimiento >= current_date) THEN
    RAISE EXCEPTION 'Datos personales inválidos';
  END IF;

  BEGIN
    UPDATE public.usuarios
    SET rol = p_rol::public.rol_usuario,
        nombre = trim(p_nombre),
        apellidos = trim(p_apellidos),
        telefono = p_telefono,
        dni = p_dni,
        fecha_nacimiento = p_fecha_nacimiento
    WHERE id = v_uid;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'El teléfono o DNI ingresado ya pertenece a otra cuenta';
  END;

  IF p_rol = 'conductor' THEN
    INSERT INTO public.conductores_perfil (usuario_id, estado)
    VALUES (v_uid, 'pendiente') ON CONFLICT (usuario_id) DO NOTHING;
  ELSE
    INSERT INTO public.pasajeros_perfil (usuario_id)
    VALUES (v_uid) ON CONFLICT (usuario_id) DO NOTHING;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.completar_perfil_oauth(TEXT, TEXT, TEXT, TEXT, TEXT, DATE)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.completar_perfil_oauth(TEXT, TEXT, TEXT, TEXT, TEXT, DATE)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.verificar_disponibilidad_cuenta(
  p_email TEXT DEFAULT NULL,
  p_telefono TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email_limpio TEXT;
  v_telefono_limpio TEXT;
  v_email_existe BOOLEAN := false;
  v_telefono_existe BOOLEAN := false;
BEGIN
  IF p_email IS NOT NULL AND trim(p_email) <> '' THEN
    v_email_limpio := lower(trim(p_email));
    IF EXISTS (
      SELECT 1 FROM auth.users WHERE lower(trim(email)) = v_email_limpio
    ) THEN
      v_email_existe := true;
    END IF;
  END IF;

  IF p_telefono IS NOT NULL AND trim(p_telefono) <> '' THEN
    v_telefono_limpio := regexp_replace(trim(p_telefono), '\D', '', 'g');
    IF EXISTS (
      SELECT 1 FROM public.usuarios
      WHERE regexp_replace(trim(COALESCE(telefono, '')), '\D', '', 'g') = v_telefono_limpio
    ) THEN
      v_telefono_existe := true;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'email_disponible', NOT v_email_existe,
    'telefono_disponible', NOT v_telefono_existe
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verificar_disponibilidad_cuenta(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verificar_disponibilidad_cuenta(TEXT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.notificar_aprobacion_conductor_webhook()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_project_url TEXT;
  v_service_role_key TEXT;
  v_webhook_secret TEXT;
BEGIN
  IF NEW.estado IS DISTINCT FROM 'aprobado'
     OR OLD.estado IS NOT DISTINCT FROM 'aprobado' THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT
      max(decrypted_secret) FILTER (WHERE name = 'altokke_project_url'),
      max(decrypted_secret) FILTER (WHERE name = 'altokke_service_role_key'),
      max(decrypted_secret) FILTER (WHERE name = 'altokke_approval_webhook_secret')
    INTO v_project_url, v_service_role_key, v_webhook_secret
    FROM vault.decrypted_secrets
    WHERE name IN ('altokke_project_url', 'altokke_service_role_key', 'altokke_approval_webhook_secret');

    IF v_project_url IS NULL
       OR v_service_role_key IS NULL
       OR v_webhook_secret IS NULL THEN
      RAISE WARNING 'Webhook de aprobación no enviado: faltan secretos requeridos en Vault.';
      RETURN NEW;
    END IF;

    PERFORM net.http_post(
      url := pg_catalog.rtrim(v_project_url, '/') || '/functions/v1/notificar-aprobacion-conductor',
      headers := pg_catalog.jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_service_role_key,
        'x-webhook-secret', v_webhook_secret
      ),
      body := pg_catalog.jsonb_build_object(
        'type', 'UPDATE',
        'table', 'conductores_perfil',
        'schema', 'public',
        'record', pg_catalog.to_jsonb(NEW),
        'old_record', pg_catalog.to_jsonb(OLD)
      ),
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'No se pudo encolar webhook de aprobación (SQLSTATE %)', SQLSTATE;
  END;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notificar_aprobacion_conductor_webhook()
  FROM PUBLIC, anon, authenticated;

-- 11. Optimizar lectura de Vault en notificar_evento_viaje_webhook y validar monto/campos en registrar_reclamacion_publica.
CREATE OR REPLACE FUNCTION public.notificar_evento_viaje_webhook()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_project_url TEXT;
  v_service_role_key TEXT;
  v_webhook_secret TEXT;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.estado IS NOT DISTINCT FROM OLD.estado
     AND NEW.conductor_id IS NOT DISTINCT FROM OLD.conductor_id
     AND NEW.pago_estado IS NOT DISTINCT FROM OLD.pago_estado THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT
      max(decrypted_secret) FILTER (WHERE name = 'altokke_project_url'),
      max(decrypted_secret) FILTER (WHERE name = 'altokke_service_role_key'),
      max(decrypted_secret) FILTER (WHERE name = 'altokke_approval_webhook_secret')
    INTO v_project_url, v_service_role_key, v_webhook_secret
    FROM vault.decrypted_secrets
    WHERE name IN ('altokke_project_url', 'altokke_service_role_key', 'altokke_approval_webhook_secret');

    IF v_project_url IS NULL
       OR v_service_role_key IS NULL
       OR v_webhook_secret IS NULL THEN
      RAISE WARNING 'No se pudo enviar el evento de viaje: faltan secretos en Vault.';
      RETURN NEW;
    END IF;

    PERFORM net.http_post(
      url := pg_catalog.rtrim(v_project_url, '/') || '/functions/v1/notificar-evento-viaje',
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
        'old_record', CASE WHEN TG_OP = 'UPDATE' THEN pg_catalog.to_jsonb(OLD) ELSE NULL END
      ),
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'No se pudo encolar el evento de viaje (SQLSTATE %)', SQLSTATE;
  END;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notificar_evento_viaje_webhook()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_reclamacion_publica(
  p_tipo_reclamo TEXT,
  p_consumidor_nombre TEXT,
  p_consumidor_tipo_doc TEXT,
  p_consumidor_dni TEXT,
  p_consumidor_email TEXT,
  p_consumidor_telefono TEXT,
  p_consumidor_direccion TEXT,
  p_monto_reclamado NUMERIC,
  p_descripcion_hechos TEXT,
  p_pedido_concreto TEXT,
  p_ip_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_correlativo_num BIGINT;
  v_codigo TEXT;
  v_reclamacion_id UUID;
  v_conteo_reciente INT;
  v_conteo_ip INT;
  v_anio TEXT;
  v_monto NUMERIC := COALESCE(p_monto_reclamado, 0.00);
BEGIN
  IF p_tipo_reclamo IS NULL OR p_tipo_reclamo NOT IN ('queja', 'reclamo') THEN
    RAISE EXCEPTION 'Tipo de reclamo inválido';
  END IF;

  IF p_consumidor_tipo_doc IS NULL OR p_consumidor_tipo_doc NOT IN ('DNI', 'CE', 'PASAPORTE', 'RUC', 'OTRO') THEN
    RAISE EXCEPTION 'Tipo de documento inválido';
  END IF;

  IF COALESCE(length(trim(p_consumidor_nombre)), 0) = 0
     OR COALESCE(length(trim(p_consumidor_dni)), 0) = 0
     OR COALESCE(length(trim(p_consumidor_email)), 0) = 0
     OR COALESCE(length(trim(p_descripcion_hechos)), 0) = 0
     OR COALESCE(length(trim(p_pedido_concreto)), 0) = 0 THEN
    RAISE EXCEPTION 'Faltan datos obligatorios de la reclamación';
  END IF;

  IF v_monto = 'NaN'::numeric OR v_monto < 0 OR v_monto > 99999999.99
     OR v_monto <> round(v_monto, 2) THEN
    RAISE EXCEPTION 'El monto reclamado no puede ser negativo ni exceder el límite permitido';
  END IF;

  SELECT count(*) INTO v_conteo_reciente
  FROM public.reclamaciones_libro
  WHERE (lower(consumidor_email) = lower(trim(p_consumidor_email)) OR consumidor_dni = trim(p_consumidor_dni))
    AND creado_en > (now() - INTERVAL '1 hour');

  IF v_conteo_reciente >= 3 THEN
    RAISE EXCEPTION 'Límite de envíos excedido: Ya se han registrado reclamaciones recientes con estos datos. Espera una hora antes de reintentar.';
  END IF;

  IF p_ip_hash IS NOT NULL AND trim(p_ip_hash) <> '' THEN
    SELECT count(*) INTO v_conteo_ip
    FROM public.reclamaciones_libro
    WHERE ip_hash = trim(p_ip_hash)
      AND creado_en > (now() - INTERVAL '1 hour');

    IF v_conteo_ip >= 5 THEN
      RAISE EXCEPTION 'Límite de solicitudes por conexión alcanzado: Se detectaron múltiples envíos desde este origen. Intenta más tarde.';
    END IF;
  END IF;

  v_correlativo_num := nextval('public.seq_reclamaciones_correlativo');
  v_anio := to_char(now(), 'YYYY');
  v_codigo := 'ALTK-REC-' || v_anio || '-' || lpad(v_correlativo_num::text, greatest(5, length(v_correlativo_num::text)), '0');

  INSERT INTO public.reclamaciones_libro (
    codigo_correlativo, tipo_reclamo, consumidor_nombre, consumidor_tipo_doc,
    consumidor_dni, consumidor_email, consumidor_telefono, consumidor_direccion,
    monto_reclamado, descripcion_hechos, pedido_concreto, ip_hash, estado
  ) VALUES (
    v_codigo, p_tipo_reclamo, trim(p_consumidor_nombre), p_consumidor_tipo_doc,
    trim(p_consumidor_dni), lower(trim(p_consumidor_email)), COALESCE(trim(p_consumidor_telefono), ''),
    COALESCE(trim(p_consumidor_direccion), ''), v_monto, trim(p_descripcion_hechos),
    trim(p_pedido_concreto), NULLIF(trim(p_ip_hash), ''), 'pendiente'
  ) RETURNING id INTO v_reclamacion_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_reclamacion_id,
    'codigo', v_codigo,
    'fecha', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_reclamacion_publica(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_reclamacion_publica(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT)
  TO service_role;

NOTIFY pgrst, 'reload schema';
