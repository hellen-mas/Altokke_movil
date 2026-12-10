-- Contrato canónico de reporte de incidentes de conductor.
CREATE OR REPLACE FUNCTION public.reportar_incidente(
  p_tipo TEXT,
  p_descripcion TEXT,
  p_viaje_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_usuario_id UUID := auth.uid();
  v_tipo TEXT := btrim(p_tipo);
  v_descripcion TEXT := btrim(p_descripcion);
  v_log_id UUID;
BEGIN
  IF v_usuario_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.usuarios AS u
    JOIN public.conductores_perfil AS cp ON cp.usuario_id = u.id
    WHERE u.id = v_usuario_id
      AND u.rol = 'conductor'
      AND u.estado_cuenta = 'activo'
      AND cp.estado = 'aprobado'
  ) THEN
    RAISE EXCEPTION 'Se requiere una cuenta de conductor activa y aprobada' USING ERRCODE = '42501';
  END IF;

  IF v_tipo IS NULL OR v_tipo NOT IN ('SEGURIDAD', 'PASAJERO', 'PAGO', 'VEHICULO', 'OTRO')
     OR v_descripcion IS NULL OR char_length(v_descripcion) NOT BETWEEN 10 AND 600 THEN
    RAISE EXCEPTION 'El tipo o la descripción del incidente no son válidos' USING ERRCODE = '22023';
  END IF;

  IF p_viaje_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.viajes
    WHERE id = p_viaje_id AND conductor_id = v_usuario_id
  ) THEN
    RAISE EXCEPTION 'El viaje no pertenece al conductor' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.auditoria_logs (usuario_id, accion, entidad, entidad_id, detalles)
  VALUES (
    v_usuario_id,
    'INCIDENTE_REPORTADO',
    'soporte_incidentes',
    p_viaje_id::TEXT,
    jsonb_build_object(
      'tipo', v_tipo,
      'descripcion', v_descripcion,
      'viaje_id', p_viaje_id,
      'reportado_en', now()
    )
  )
  RETURNING id INTO v_log_id;

  RETURN jsonb_build_object('success', true, 'log_id', v_log_id);
END;
$$;

REVOKE ALL ON FUNCTION public.reportar_incidente(TEXT, TEXT, UUID)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reportar_incidente(TEXT, TEXT, UUID)
  TO authenticated;
