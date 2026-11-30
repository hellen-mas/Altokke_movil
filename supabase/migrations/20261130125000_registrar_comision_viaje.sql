-- Activación financiera. Cobra únicamente al finalizar viajes después de esta migración.
ALTER TABLE public.configuracion_app
  ADD COLUMN IF NOT EXISTS saldo_minimo_operativo NUMERIC(10,2) NOT NULL DEFAULT -10.00;

ALTER TABLE public.billetera_movimientos
  ADD COLUMN IF NOT EXISTS viaje_id uuid REFERENCES public.viajes(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_billetera_comision_viaje
  ON public.billetera_movimientos (viaje_id)
  WHERE tipo = 'comision_viaje' AND viaje_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.finalizar_viaje(p_viaje_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_conductor uuid := auth.uid();
  v_viaje public.viajes%ROWTYPE;
  v_porcentaje numeric;
  v_saldo_minimo numeric;
  v_tarifa numeric;
  v_comision numeric(10,2);
  v_saldo_nuevo numeric;
BEGIN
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
  IF v_viaje.estado = 'finalizado' THEN RETURN; END IF;
  IF v_viaje.estado IS DISTINCT FROM 'en_viaje' THEN
    RAISE EXCEPTION 'Solo puedes finalizar un viaje en curso';
  END IF;

  SELECT comision_porcentaje, saldo_minimo_operativo INTO v_porcentaje, v_saldo_minimo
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
    );
  END IF;

  UPDATE public.conductores_perfil
  SET saldo_billetera = coalesce(saldo_billetera, 0) - v_comision,
      viajes_completados = coalesce(viajes_completados, 0) + 1
  WHERE usuario_id = v_conductor RETURNING saldo_billetera INTO v_saldo_nuevo;

  UPDATE public.viajes
  SET estado = 'finalizado', tarifa_final = v_tarifa, finalizado_en = now(), actualizado_en = now()
  WHERE id = p_viaje_id;

  -- El trigger de disponibilidad solo permite desconectarse al terminar el viaje.
  IF v_saldo_nuevo < v_saldo_minimo THEN
    UPDATE public.conductores_perfil SET en_linea = false
    WHERE usuario_id = v_conductor AND en_linea IS TRUE;
  END IF;

END;
$$;

REVOKE ALL ON FUNCTION public.finalizar_viaje(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalizar_viaje(uuid) TO authenticated;
