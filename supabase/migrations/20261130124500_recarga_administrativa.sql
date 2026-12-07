-- Recarga administrativa con el mismo libro e idempotencia de la operación bancaria.
CREATE OR REPLACE FUNCTION public.admin_recargar_billetera_efectivo(
  p_conductor_id uuid, p_monto numeric, p_operacion_id uuid, p_descripcion text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_resultado jsonb;
  v_descripcion text := nullif(btrim(p_descripcion), '');
BEGIN
  IF NOT public.es_admin_kyc() THEN
    RAISE EXCEPTION 'Se requiere una cuenta administrativa activa con MFA' USING ERRCODE = '42501';
  END IF;
  IF p_operacion_id IS NULL OR p_monto IS NULL OR p_monto < 1 OR p_monto > 10000
      OR p_monto <> round(p_monto, 2) OR v_descripcion IS NULL OR length(v_descripcion) > 500 THEN
    RAISE EXCEPTION 'Datos de recarga manual inválidos';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.usuarios WHERE id = p_conductor_id AND rol = 'conductor' AND estado_cuenta = 'activo'
  ) THEN
    RAISE EXCEPTION 'Cuenta del conductor no disponible';
  END IF;

  v_resultado := public.recargar_billetera_conductor(
    p_conductor_id, p_monto, 'ADM-' || p_operacion_id::text, v_descripcion
  );
  IF (v_resultado->>'ok')::boolean AND NOT coalesce((v_resultado->>'duplicada')::boolean, false) THEN
    INSERT INTO public.auditoria_logs (usuario_id, accion, entidad, entidad_id, detalles)
    VALUES (auth.uid(), 'RECARGA_BILLETERA_MANUAL', 'billetera_movimientos', v_resultado->>'movimiento_id',
      v_resultado || jsonb_build_object('conductor_id', p_conductor_id, 'monto', p_monto, 'motivo', v_descripcion));
  END IF;
  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_recargar_billetera_efectivo(uuid, numeric, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_recargar_billetera_efectivo(uuid, numeric, uuid, text) TO authenticated;
