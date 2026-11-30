ALTER TABLE public.documentos ADD COLUMN IF NOT EXISTS fecha_vencimiento DATE;
ALTER TABLE public.conductores_perfil
  ADD COLUMN IF NOT EXISTS pantalla_aprobacion_vista BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.auditoria_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  accion TEXT NOT NULL,
  entidad TEXT NOT NULL,
  entidad_id TEXT,
  detalles JSONB DEFAULT '{}'::jsonb,
  ip_address TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.auditoria_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.auditoria_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.auditoria_logs TO authenticated;
GRANT ALL ON public.auditoria_logs TO service_role;

CREATE OR REPLACE FUNCTION public.registrar_documento_conductor(
  p_tipo public.tipo_documento,
  p_ruta text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  -- JWT: Identidad criptografica resuelta desde el token JWT enviado por el cliente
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

  -- Solo aceptar archivos que ya existen en el bucket privado.
  IF NOT EXISTS (
    SELECT 1
    FROM storage.objects
    WHERE bucket_id = 'documentos-conductores'
      AND name = p_ruta
  ) THEN
    RAISE EXCEPTION 'Archivo no encontrado en Storage';
  END IF;

  -- pg_advisory_xact_lock: Candado transaccional consultivo para serializar intentos simultáneos del mismo usuario y tipo
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      v_usuario::text || ':' || p_tipo::text,
      0
    )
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
    INSERT INTO public.documentos (
      usuario_id, tipo, url_archivo, estado
    )
    VALUES (
      v_usuario, p_tipo, p_ruta, 'pendiente'
    );

  ELSIF v_estado = 'rechazado' THEN
    UPDATE public.documentos
    SET
      url_archivo = p_ruta,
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
$$;

REVOKE ALL ON FUNCTION public.registrar_documento_conductor(
  public.tipo_documento, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.registrar_documento_conductor(
  public.tipo_documento, text
) TO authenticated;

REVOKE INSERT ON public.documentos FROM PUBLIC, anon, authenticated;
REVOKE INSERT (usuario_id, tipo, url_archivo) ON public.documentos FROM PUBLIC, anon, authenticated;

ALTER TABLE public.calificaciones ADD COLUMN IF NOT EXISTS etiquetas TEXT[] DEFAULT '{}';
GRANT INSERT (etiquetas) ON public.calificaciones TO authenticated;

CREATE TABLE IF NOT EXISTS public.reclamaciones_libro (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_correlativo TEXT UNIQUE NOT NULL,
  tipo_bien TEXT NOT NULL DEFAULT 'Servicio de Intermediación Tecnológica en Mototaxi',
  tipo_reclamo TEXT NOT NULL CHECK (tipo_reclamo IN ('queja', 'reclamo')),
  consumidor_nombre TEXT NOT NULL,
  consumidor_tipo_doc TEXT NOT NULL CHECK (consumidor_tipo_doc IN ('DNI', 'CE', 'PASAPORTE', 'OTRO')),
  consumidor_dni TEXT NOT NULL,
  consumidor_email TEXT NOT NULL,
  consumidor_telefono TEXT NOT NULL,
  consumidor_direccion TEXT NOT NULL,
  monto_reclamado NUMERIC(10, 2) DEFAULT 0.00,
  descripcion_hechos TEXT NOT NULL,
  pedido_concreto TEXT NOT NULL,
  ip_hash TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'en_proceso', 'atendido', 'archivado')),
  respuesta_administrador TEXT,
  fecha_respuesta TIMESTAMPTZ,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Migración aditiva idempotente si la tabla ya existía
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'reclamaciones_libro' AND column_name = 'ip_hash'
  ) THEN
    ALTER TABLE public.reclamaciones_libro ADD COLUMN ip_hash TEXT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_reclamaciones_ip_hash_creado_en ON public.reclamaciones_libro(ip_hash, creado_en);
CREATE SEQUENCE IF NOT EXISTS public.seq_reclamaciones_correlativo START 1 INCREMENT 1;

ALTER TABLE public.reclamaciones_libro ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.reclamaciones_libro FROM PUBLIC, anon;
GRANT SELECT ON public.reclamaciones_libro TO authenticated;

GRANT ALL ON public.reclamaciones_libro TO service_role;
DROP POLICY IF EXISTS reclamaciones_admin_all ON public.reclamaciones_libro;
CREATE POLICY reclamaciones_admin_all ON public.reclamaciones_libro
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.usuarios
      WHERE id = (SELECT auth.uid()) AND rol = 'admin' AND estado_cuenta = 'activo'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.usuarios
      WHERE id = (SELECT auth.uid()) AND rol = 'admin' AND estado_cuenta = 'activo'));

-- Vía controlada RPC con rate limiting persistente en BD (por identidad e IP)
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
BEGIN
  -- 1. Rate limiting por identidad (DNI o email): máximo 3 por hora
  SELECT count(*) INTO v_conteo_reciente
  FROM public.reclamaciones_libro
  WHERE (lower(consumidor_email) = lower(trim(p_consumidor_email)) OR consumidor_dni = trim(p_consumidor_dni))
    AND creado_en > (now() - INTERVAL '1 hour');

  IF v_conteo_reciente >= 3 THEN
    RAISE EXCEPTION 'Límite de envíos excedido: Ya se han registrado reclamaciones recientes con estos datos. Espera una hora antes de reintentar.';
  END IF;

  -- 2. Rate limiting por IP hash (anti-bot / anti-scraping / flood control): máximo 5 por hora por IP
  IF p_ip_hash IS NOT NULL AND trim(p_ip_hash) <> '' THEN
    SELECT count(*) INTO v_conteo_ip
    FROM public.reclamaciones_libro
    WHERE ip_hash = trim(p_ip_hash)
      AND creado_en > (now() - INTERVAL '1 hour');

    IF v_conteo_ip >= 5 THEN
      RAISE EXCEPTION 'Límite de solicitudes por conexión alcanzado: Se detectaron múltiples envíos desde este origen. Intenta más tarde.';
    END IF;
  END IF;

  -- 3. Generar correlativo atómico determinista
  v_correlativo_num := nextval('public.seq_reclamaciones_correlativo');
  v_anio := to_char(now(), 'YYYY');
  v_codigo := 'ALTK-REC-' || v_anio || '-' || lpad(v_correlativo_num::text, greatest(5, length(v_correlativo_num::text)), '0');

  -- 4. Inserción protegida
  INSERT INTO public.reclamaciones_libro (
    codigo_correlativo,
    tipo_reclamo,
    consumidor_nombre,
    consumidor_tipo_doc,
    consumidor_dni,
    consumidor_email,
    consumidor_telefono,
    consumidor_direccion,
    monto_reclamado,
    descripcion_hechos,
    pedido_concreto,
    ip_hash,
    estado
  ) VALUES (
    v_codigo,
    p_tipo_reclamo,
    trim(p_consumidor_nombre),
    p_consumidor_tipo_doc,
    trim(p_consumidor_dni),
    lower(trim(p_consumidor_email)),
    trim(p_consumidor_telefono),
    trim(p_consumidor_direccion),
    COALESCE(p_monto_reclamado, 0.00),
    trim(p_descripcion_hechos),
    trim(p_pedido_concreto),
    NULLIF(trim(p_ip_hash), ''),
    'pendiente'
  ) RETURNING id INTO v_reclamacion_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_reclamacion_id,
    'codigo', v_codigo,
    'fecha', now()
  );
END;
$$;

-- Restringir RPC exclusivamente a service_role (invocada por Edge Function registrar-reclamacion)
REVOKE ALL ON FUNCTION public.registrar_reclamacion_publica(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_reclamacion_publica(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT) TO service_role;
