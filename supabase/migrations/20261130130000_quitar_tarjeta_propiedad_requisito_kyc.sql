-- La tarjeta de propiedad no forma parte de los documentos solicitados en el registro móvil.
-- Se conserva el tipo histórico para consultar expedientes antiguos, pero no bloquea aprobaciones.
CREATE OR REPLACE FUNCTION public.admin_decidir_expediente_kyc(
  p_conductor_id uuid, p_nuevo_estado text, p_motivo text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_estado public.estado_verificacion;
  v_hoy date := (now() AT TIME ZONE 'America/Lima')::date;
  v_faltantes text[];
  v_motivo text := nullif(btrim(p_motivo), '');
BEGIN
  IF NOT public.es_admin_kyc() THEN
    RAISE EXCEPTION 'Se requiere una cuenta administrativa activa con MFA' USING ERRCODE = '42501';
  END IF;
  IF p_nuevo_estado IS NULL OR p_nuevo_estado NOT IN ('pendiente', 'aprobado', 'rechazado', 'suspendido')
      OR length(v_motivo) > 500 OR (p_nuevo_estado = 'rechazado' AND v_motivo IS NULL) THEN
    RAISE EXCEPTION 'Decisión o motivo del expediente inválido';
  END IF;

  SELECT p.estado INTO v_estado FROM public.conductores_perfil p
  JOIN public.usuarios u ON u.id = p.usuario_id AND u.rol = 'conductor' AND u.estado_cuenta = 'activo'
  WHERE p.usuario_id = p_conductor_id FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conductor activo no encontrado'; END IF;

  IF p_nuevo_estado = 'aprobado' THEN
    IF NOT EXISTS (SELECT 1 FROM public.vehiculos WHERE conductor_id = p_conductor_id) THEN
      RAISE EXCEPTION 'Falta registrar el vehículo del conductor';
    END IF;
    WITH actuales AS (
      SELECT DISTINCT ON (d.tipo) d.tipo::text AS tipo, d.estado, d.fecha_vencimiento, d.url_archivo
      FROM public.documentos d WHERE d.usuario_id = p_conductor_id
      ORDER BY d.tipo, d.fecha_subida DESC NULLS LAST, d.id DESC
    ), requeridos AS (
      SELECT unnest(ARRAY['LICENCIA','SOAT','ANTECEDENTES','SELFIE']
        || CASE WHEN EXISTS (SELECT 1 FROM actuales WHERE tipo = 'DNI')
                  AND NOT EXISTS (SELECT 1 FROM actuales WHERE tipo IN ('DNI_FRONTAL','DNI_POSTERIOR'))
          THEN ARRAY['DNI'] ELSE ARRAY['DNI_FRONTAL','DNI_POSTERIOR'] END) AS tipo
    )
    SELECT array_agg(r.tipo ORDER BY r.tipo) INTO v_faltantes FROM requeridos r
    LEFT JOIN actuales a ON a.tipo = r.tipo
    WHERE a.estado IS DISTINCT FROM 'aprobado'
      OR (r.tipo IN ('LICENCIA', 'SOAT') AND a.fecha_vencimiento IS NULL)
      OR a.fecha_vencimiento < v_hoy
      OR NOT coalesce(public.archivo_kyc_disponible(p_conductor_id, a.url_archivo), false);
    IF v_faltantes IS NOT NULL THEN
      RAISE EXCEPTION 'Expediente incompleto o vencido: %', array_to_string(v_faltantes, ', ');
    END IF;
  END IF;

  UPDATE public.conductores_perfil SET estado = p_nuevo_estado::public.estado_verificacion,
    en_linea = CASE WHEN p_nuevo_estado <> 'aprobado' THEN false ELSE en_linea END,
    pantalla_aprobacion_vista = CASE WHEN v_estado::text <> p_nuevo_estado THEN false ELSE pantalla_aprobacion_vista END
  WHERE usuario_id = p_conductor_id;

  INSERT INTO public.auditoria_logs (usuario_id, accion, entidad, entidad_id, detalles)
  VALUES (auth.uid(), 'CAMBIO_ESTADO_CONDUCTOR_' || upper(p_nuevo_estado), 'conductores_perfil',
    p_conductor_id::text, jsonb_build_object('nuevo_estado', p_nuevo_estado, 'motivo', v_motivo));
  RETURN jsonb_build_object('ok', true, 'estado', p_nuevo_estado);
END;
$$;
