-- Remove the obsolete ownership-card document kind while preserving all other document types and rows.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.documentos
    WHERE tipo::text = 'TARJETA_PROPIEDAD'
  ) THEN
    RAISE EXCEPTION 'Cannot remove TARJETA_PROPIEDAD: historical document rows exist';
  END IF;
END
$$;

CREATE TYPE public.tipo_documento_sin_tarjeta AS ENUM (
  'DNI',
  'LICENCIA',
  'SOAT',
  'ANTECEDENTES',
  'DNI_FRONTAL',
  'DNI_POSTERIOR',
  'SELFIE',
  'FOTO_VEHICULO',
  'DOCUMENTO_ADICIONAL'
);

DROP FUNCTION public.registrar_documento_conductor(public.tipo_documento, text);

ALTER TABLE public.documentos
  ALTER COLUMN tipo TYPE public.tipo_documento_sin_tarjeta
  USING tipo::text::public.tipo_documento_sin_tarjeta;

DROP TYPE public.tipo_documento;
ALTER TYPE public.tipo_documento_sin_tarjeta RENAME TO tipo_documento;

CREATE FUNCTION public.registrar_documento_conductor(
  p_tipo public.tipo_documento,
  p_ruta text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_usuario uuid := auth.uid();
  v_documento_id uuid;
  v_estado public.estado_verificacion;
BEGIN
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Sesión requerida';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.conductores_perfil
    WHERE usuario_id = v_usuario
      AND estado = 'pendiente'
  ) THEN
    RAISE EXCEPTION 'La solicitud no permite registrar documentos';
  END IF;

  IF p_tipo IS NULL OR p_tipo::text NOT IN (
    'DNI_FRONTAL',
    'DNI_POSTERIOR',
    'SELFIE',
    'LICENCIA',
    'SOAT',
    'ANTECEDENTES'
  ) THEN
    RAISE EXCEPTION 'Tipo de documento no permitido';
  END IF;

  IF p_ruta IS NULL
     OR p_ruta NOT LIKE v_usuario::text || '/%'
     OR position('..' IN p_ruta) > 0 THEN
    RAISE EXCEPTION 'Ruta de documento no autorizada';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM storage.objects
    WHERE bucket_id = 'documentos-conductores'
      AND name = p_ruta
  ) THEN
    RAISE EXCEPTION 'Archivo no encontrado en Storage';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_usuario::text || ':' || p_tipo::text, 0)
  );

  SELECT id, estado
  INTO v_documento_id, v_estado
  FROM public.documentos
  WHERE usuario_id = v_usuario
    AND tipo = p_tipo
  ORDER BY fecha_subida DESC, id DESC
  LIMIT 1
  FOR UPDATE;

  IF v_documento_id IS NULL THEN
    INSERT INTO public.documentos (usuario_id, tipo, url_archivo, estado)
    VALUES (v_usuario, p_tipo, p_ruta, 'pendiente');
  ELSIF v_estado = 'rechazado' THEN
    UPDATE public.documentos
    SET url_archivo = p_ruta,
        estado = 'pendiente',
        motivo_rechazo = NULL,
        fecha_subida = now()
    WHERE id = v_documento_id;
  ELSIF v_estado IN ('pendiente', 'aprobado') THEN
    RETURN;
  ELSE
    RAISE EXCEPTION 'El documento no admite cambios';
  END IF;
END;
$function$;

ALTER FUNCTION public.registrar_documento_conductor(public.tipo_documento, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.registrar_documento_conductor(public.tipo_documento, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.registrar_documento_conductor(public.tipo_documento, text)
  TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';