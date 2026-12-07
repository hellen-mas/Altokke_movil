-- Contrato KYC compartido por móvil y administración.
ALTER TYPE public.tipo_documento ADD VALUE IF NOT EXISTS 'FOTO_VEHICULO';
ALTER TYPE public.tipo_documento ADD VALUE IF NOT EXISTS 'DOCUMENTO_ADICIONAL';

CREATE INDEX IF NOT EXISTS idx_documentos_usuario_tipo_version
  ON public.documentos (usuario_id, tipo, fecha_subida DESC NULLS LAST, id DESC);

CREATE OR REPLACE FUNCTION public.es_admin_kyc()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce((SELECT auth.jwt())->>'aal' = 'aal2', false)
    AND EXISTS (
      SELECT 1 FROM public.usuarios
      WHERE id = (SELECT auth.uid()) AND rol = 'admin' AND estado_cuenta = 'activo'
    );
$$;

CREATE OR REPLACE FUNCTION public.es_conductor_kyc()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios u
    JOIN public.conductores_perfil p ON p.usuario_id = u.id
    WHERE u.id = (SELECT auth.uid()) AND u.rol = 'conductor' AND u.estado_cuenta = 'activo'
  );
$$;

REVOKE ALL ON FUNCTION public.es_admin_kyc(), public.es_conductor_kyc() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_admin_kyc(), public.es_conductor_kyc() TO authenticated;

-- El mismo nivel debe gobernar las políticas y RPC administrativas ya publicadas.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.es_admin_kyc(); $$;

-- Las políticas restrictivas se combinan con cualquier política permisiva de otros entornos.
ALTER TABLE public.documentos ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.documentos FROM PUBLIC, anon, authenticated;
REVOKE INSERT (usuario_id, tipo, url_archivo) ON public.documentos FROM PUBLIC, anon, authenticated;
CREATE POLICY kyc_documentos_limitar_lectura ON public.documentos AS RESTRICTIVE
  FOR SELECT TO authenticated
  USING ((SELECT public.es_admin_kyc())
    OR (usuario_id = (SELECT auth.uid()) AND (SELECT public.es_conductor_kyc())));

UPDATE storage.buckets SET public = false WHERE id = 'documentos-conductores' AND public;
CREATE POLICY kyc_archivos_limitar_lectura ON storage.objects AS RESTRICTIVE
  FOR SELECT TO authenticated
  USING (bucket_id <> 'documentos-conductores' OR (SELECT public.es_admin_kyc())
    OR (split_part(name, '/', 1) = (SELECT auth.uid())::text AND (SELECT public.es_conductor_kyc())));
CREATE POLICY kyc_archivos_admin_lectura ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documentos-conductores' AND (SELECT public.es_admin_kyc()));
CREATE POLICY kyc_archivos_limitar_subida ON storage.objects AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id <> 'documentos-conductores'
    OR (split_part(name, '/', 1) = (SELECT auth.uid())::text
      AND name ~ '^[0-9a-f-]{36}/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|pdf)$'
      AND (SELECT public.es_conductor_kyc())));
CREATE POLICY kyc_archivos_inmutables_actualizar ON storage.objects AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (bucket_id <> 'documentos-conductores')
  WITH CHECK (bucket_id <> 'documentos-conductores');
CREATE POLICY kyc_archivos_inmutables_borrar ON storage.objects AS RESTRICTIVE
  FOR DELETE TO authenticated USING (bucket_id <> 'documentos-conductores');

CREATE OR REPLACE FUNCTION public.archivo_kyc_disponible(p_usuario uuid, p_ruta text)
RETURNS boolean
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT split_part(p_ruta, '/', 1) = p_usuario::text
    AND EXISTS (
      SELECT 1 FROM storage.objects
      WHERE bucket_id = 'documentos-conductores' AND name = p_ruta
        AND metadata->>'mimetype' IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
    );
$$;
REVOKE ALL ON FUNCTION public.archivo_kyc_disponible(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_documento_conductor(p_tipo public.tipo_documento, p_ruta text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_usuario uuid := auth.uid();
  v_perfil public.estado_verificacion;
  v_actual public.documentos%ROWTYPE;
  v_hoy date := (now() AT TIME ZONE 'America/Lima')::date;
BEGIN
  IF NOT public.es_conductor_kyc() THEN
    RAISE EXCEPTION 'Cuenta de conductor activa requerida' USING ERRCODE = '42501';
  END IF;

  SELECT estado INTO v_perfil FROM public.conductores_perfil
  WHERE usuario_id = v_usuario FOR UPDATE;
  IF v_perfil IS NULL OR v_perfil = 'suspendido' THEN
    RAISE EXCEPTION 'La solicitud no permite registrar documentos';
  END IF;
  IF p_tipo IS NULL OR p_tipo::text NOT IN (
    'DNI_FRONTAL', 'DNI_POSTERIOR', 'SELFIE', 'LICENCIA', 'SOAT', 'ANTECEDENTES',
    'TARJETA_PROPIEDAD', 'FOTO_VEHICULO', 'DOCUMENTO_ADICIONAL'
  ) THEN
    RAISE EXCEPTION 'Tipo de documento no permitido';
  END IF;
  IF p_ruta IS NULL OR p_ruta !~ '^[0-9a-f-]{36}/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|pdf)$'
      OR NOT coalesce(public.archivo_kyc_disponible(v_usuario, p_ruta), false) THEN
    RAISE EXCEPTION 'No se encontró un archivo válido en tu carpeta privada';
  END IF;

  SELECT * INTO v_actual FROM public.documentos
  WHERE usuario_id = v_usuario AND tipo = p_tipo
  ORDER BY fecha_subida DESC NULLS LAST, id DESC LIMIT 1;
  IF v_actual.url_archivo = p_ruta THEN
    IF v_actual.estado = 'rechazado'
        OR v_actual.fecha_vencimiento < v_hoy THEN
      RAISE EXCEPTION 'Adjunta un archivo diferente para reemplazar el documento';
    END IF;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.documentos WHERE usuario_id = v_usuario AND url_archivo = p_ruta) THEN
    RAISE EXCEPTION 'El archivo ya fue usado en el expediente';
  END IF;
  IF v_actual.id IS NOT NULL AND v_actual.estado IS DISTINCT FROM 'rechazado'
      AND (v_actual.fecha_vencimiento IS NULL OR v_actual.fecha_vencimiento >= v_hoy) THEN
    RAISE EXCEPTION 'El documento actual sigue vigente o está en revisión';
  END IF;

  IF p_tipo::text IN ('DNI_FRONTAL','DNI_POSTERIOR','SELFIE','FOTO_VEHICULO') AND NOT EXISTS (
    SELECT 1 FROM storage.objects WHERE bucket_id = 'documentos-conductores'
      AND name = p_ruta AND metadata->>'mimetype' IN ('image/jpeg','image/png','image/webp')
  ) THEN
    RAISE EXCEPTION 'Este documento debe ser una imagen';
  END IF;

  INSERT INTO public.documentos (usuario_id, tipo, url_archivo, estado, fecha_subida)
  VALUES (v_usuario, p_tipo, p_ruta, 'pendiente', clock_timestamp());

  IF v_perfil = 'rechazado' OR (v_perfil = 'aprobado' AND p_tipo::text NOT IN ('FOTO_VEHICULO', 'DOCUMENTO_ADICIONAL')) THEN
    UPDATE public.conductores_perfil SET estado = 'pendiente', en_linea = false,
      pantalla_aprobacion_vista = false WHERE usuario_id = v_usuario;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_decidir_documento_kyc(
  p_documento_id uuid, p_nuevo_estado text, p_motivo_rechazo text, p_vencimiento date
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_doc public.documentos%ROWTYPE;
  v_actual uuid;
  v_motivo text := nullif(btrim(p_motivo_rechazo), '');
  v_requiere_fecha boolean;
  v_fecha date;
BEGIN
  IF NOT public.es_admin_kyc() THEN
    RAISE EXCEPTION 'Se requiere una cuenta administrativa activa con MFA' USING ERRCODE = '42501';
  END IF;
  IF p_nuevo_estado IS NULL OR p_nuevo_estado NOT IN ('pendiente', 'aprobado', 'rechazado')
      OR length(v_motivo) > 500 OR (p_nuevo_estado = 'rechazado' AND v_motivo IS NULL) THEN
    RAISE EXCEPTION 'Decisión o motivo del documento inválido';
  END IF;

  SELECT * INTO v_doc FROM public.documentos WHERE id = p_documento_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Documento no encontrado'; END IF;
  PERFORM 1 FROM public.conductores_perfil WHERE usuario_id = v_doc.usuario_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conductor no encontrado'; END IF;
  SELECT id INTO v_actual FROM public.documentos WHERE usuario_id = v_doc.usuario_id AND tipo = v_doc.tipo
    ORDER BY fecha_subida DESC NULLS LAST, id DESC LIMIT 1;
  IF v_actual IS DISTINCT FROM p_documento_id THEN
    RAISE EXCEPTION 'Se cargó una versión más reciente. Actualiza el expediente.';
  END IF;
  SELECT * INTO v_doc FROM public.documentos WHERE id = p_documento_id;
  IF v_doc.estado = 'rechazado' AND p_nuevo_estado <> 'rechazado' THEN
    RAISE EXCEPTION 'El conductor debe adjuntar una nueva versión del documento';
  END IF;
  v_fecha := coalesce(p_vencimiento, v_doc.fecha_vencimiento);
  v_requiere_fecha := v_doc.tipo::text IN ('LICENCIA', 'SOAT');

  IF p_nuevo_estado = 'aprobado' THEN
    IF v_requiere_fecha AND v_fecha IS NULL THEN
      RAISE EXCEPTION 'Registra el vencimiento indicado en el documento';
    END IF;
    IF v_fecha < (now() AT TIME ZONE 'America/Lima')::date THEN
      RAISE EXCEPTION 'El documento está vencido';
    END IF;
    IF NOT coalesce(public.archivo_kyc_disponible(v_doc.usuario_id, v_doc.url_archivo), false) THEN
      RAISE EXCEPTION 'El archivo no está disponible en Storage';
    END IF;
  END IF;

  UPDATE public.documentos SET estado = p_nuevo_estado::public.estado_verificacion,
    motivo_rechazo = CASE WHEN p_nuevo_estado = 'rechazado' THEN v_motivo END,
    fecha_vencimiento = CASE WHEN p_nuevo_estado = 'aprobado' THEN v_fecha ELSE fecha_vencimiento END
  WHERE id = p_documento_id;

  IF p_nuevo_estado <> 'aprobado' AND v_doc.tipo::text NOT IN ('FOTO_VEHICULO', 'DOCUMENTO_ADICIONAL') THEN
    UPDATE public.conductores_perfil SET estado = 'pendiente', en_linea = false, pantalla_aprobacion_vista = false
    WHERE usuario_id = v_doc.usuario_id AND estado = 'aprobado';
  END IF;

  INSERT INTO public.auditoria_logs (usuario_id, accion, entidad, entidad_id, detalles)
  VALUES (auth.uid(), 'REVISION_DOCUMENTO_KYC_' || upper(p_nuevo_estado), 'documentos', p_documento_id::text,
    jsonb_build_object('nuevo_estado', p_nuevo_estado, 'motivo_rechazo', v_motivo,
      'fecha_vencimiento', v_fecha));
  RETURN jsonb_build_object('ok', true, 'estado', p_nuevo_estado);
END;
$$;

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
      SELECT unnest(ARRAY['LICENCIA','SOAT','ANTECEDENTES','TARJETA_PROPIEDAD','SELFIE']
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

-- Mantener los puntos de acceso del panel anterior con las comprobaciones nuevas.
CREATE OR REPLACE FUNCTION public.admin_actualizar_estado_conductor(
  p_conductor_id uuid, p_nuevo_estado text, p_motivo text DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SET search_path = ''
AS $$
  SELECT public.admin_decidir_expediente_kyc(p_conductor_id, p_nuevo_estado, p_motivo);
$$;

CREATE OR REPLACE FUNCTION public.admin_revisar_documento_kyc(
  p_documento_id uuid, p_nuevo_estado text, p_motivo_rechazo text DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SET search_path = ''
AS $$
  SELECT public.admin_decidir_documento_kyc(p_documento_id, p_nuevo_estado, p_motivo_rechazo, NULL);
$$;

CREATE OR REPLACE FUNCTION public.obtener_motivo_expediente_kyc()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT a.detalles->>'motivo' FROM public.auditoria_logs a
  JOIN public.conductores_perfil p ON p.usuario_id = (SELECT auth.uid()) AND p.estado = 'rechazado'
  WHERE (SELECT public.es_conductor_kyc()) AND a.entidad = 'conductores_perfil'
    AND a.entidad_id = p.usuario_id::text AND a.accion = 'CAMBIO_ESTADO_CONDUCTOR_RECHAZADO'
  ORDER BY a.creado_en DESC, a.id DESC LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.registrar_documento_conductor(public.tipo_documento, text),
  public.admin_actualizar_estado_conductor(uuid, text, text), public.admin_revisar_documento_kyc(uuid, text, text),
  public.admin_decidir_expediente_kyc(uuid, text, text), public.admin_decidir_documento_kyc(uuid, text, text, date),
  public.obtener_motivo_expediente_kyc() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_documento_conductor(public.tipo_documento, text),
  public.admin_actualizar_estado_conductor(uuid, text, text), public.admin_revisar_documento_kyc(uuid, text, text),
  public.admin_decidir_expediente_kyc(uuid, text, text), public.admin_decidir_documento_kyc(uuid, text, text, date),
  public.obtener_motivo_expediente_kyc() TO authenticated;

-- Vincular el autor de la bitácora a su sesión y restringir la escritura directa a AAL2.
-- Las funciones SECURITY DEFINER conservan la escritura atómica con su operación.
DROP POLICY IF EXISTS "Insercion de auditoria para autenticados" ON public.auditoria_logs;
CREATE POLICY auditoria_admin_aal2_insert ON public.auditoria_logs FOR INSERT TO authenticated
  WITH CHECK (usuario_id = (SELECT auth.uid()) AND (SELECT public.es_admin_kyc())
    AND accion NOT LIKE 'CAMBIO_ESTADO_CONDUCTOR_%'
    AND accion NOT LIKE 'REVISION_DOCUMENTO_KYC_%'
    AND accion <> 'RECARGA_BILLETERA_MANUAL');
