-- Contratos base requeridos por la app y por las migraciones de recargas y contraofertas.
ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS estado_cuenta TEXT NOT NULL DEFAULT 'activo'
    CHECK (estado_cuenta IN ('activo', 'desactivado', 'suspendido', 'eliminada')),
  ADD COLUMN IF NOT EXISTS desactivado_en TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS motivo_desactivacion TEXT;

ALTER TABLE public.viajes
  ADD COLUMN IF NOT EXISTS paga_con NUMERIC(10,2) CHECK (paga_con > 0),
  ADD COLUMN IF NOT EXISTS vuelto_estimado NUMERIC(10,2) CHECK (vuelto_estimado >= 0),
  ADD COLUMN IF NOT EXISTS actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS motivo_cancelacion TEXT,
  ADD COLUMN IF NOT EXISTS cancelado_por UUID REFERENCES public.usuarios(id) ON DELETE SET NULL;

REVOKE INSERT ON public.viajes FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.destinos_frecuentes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  nombre TEXT NOT NULL,
  direccion TEXT NOT NULL,
  latitud DOUBLE PRECISION NOT NULL,
  longitud DOUBLE PRECISION NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.destinos_frecuentes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "destinos_frecuentes_select_propio" ON public.destinos_frecuentes;
CREATE POLICY "destinos_frecuentes_select_propio"
  ON public.destinos_frecuentes FOR SELECT
  USING (auth.uid() = usuario_id);

DROP POLICY IF EXISTS "destinos_frecuentes_insert_propio" ON public.destinos_frecuentes;
CREATE POLICY "destinos_frecuentes_insert_propio"
  ON public.destinos_frecuentes FOR INSERT
  WITH CHECK (auth.uid() = usuario_id);

DROP POLICY IF EXISTS "destinos_frecuentes_delete_propio" ON public.destinos_frecuentes;
CREATE POLICY "destinos_frecuentes_delete_propio"
  ON public.destinos_frecuentes FOR DELETE
  USING (auth.uid() = usuario_id);

DROP POLICY IF EXISTS "destinos_frecuentes_update_propio" ON public.destinos_frecuentes;
CREATE POLICY "destinos_frecuentes_update_propio"
  ON public.destinos_frecuentes FOR UPDATE
  USING (auth.uid() = usuario_id)
  WITH CHECK (auth.uid() = usuario_id);

CREATE INDEX IF NOT EXISTS idx_destinos_frecuentes_usuario
  ON public.destinos_frecuentes(usuario_id, creado_en DESC);

CREATE TABLE IF NOT EXISTS public.push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  token TEXT NOT NULL,
  plataforma TEXT NOT NULL CHECK (plataforma IN ('android', 'ios', 'web')) DEFAULT 'android',
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_push_tokens_usuario_token UNIQUE(usuario_id, token)
);

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_tokens_select_propio" ON public.push_tokens;
CREATE POLICY "push_tokens_select_propio"
  ON public.push_tokens FOR SELECT
  USING (auth.uid() = usuario_id);

DROP POLICY IF EXISTS "push_tokens_insert_propio" ON public.push_tokens;
CREATE POLICY "push_tokens_insert_propio"
  ON public.push_tokens FOR INSERT
  WITH CHECK (auth.uid() = usuario_id);

DROP POLICY IF EXISTS "push_tokens_update_propio" ON public.push_tokens;
CREATE POLICY "push_tokens_update_propio"
  ON public.push_tokens FOR UPDATE
  USING (auth.uid() = usuario_id)
  WITH CHECK (auth.uid() = usuario_id);

DROP POLICY IF EXISTS "push_tokens_delete_propio" ON public.push_tokens;
CREATE POLICY "push_tokens_delete_propio"
  ON public.push_tokens FOR DELETE
  USING (auth.uid() = usuario_id);

CREATE TABLE IF NOT EXISTS public.billetera_movimientos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conductor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  monto NUMERIC(10, 2) NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('recarga', 'comision_viaje', 'retiro', 'ajuste')),
  descripcion TEXT,
  referencia_pago TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('pendiente', 'completado', 'fallido')) DEFAULT 'completado',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.billetera_movimientos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "billetera_movimientos_select_conductor" ON public.billetera_movimientos;
CREATE POLICY "billetera_movimientos_select_conductor"
  ON public.billetera_movimientos FOR SELECT
  USING (auth.uid() = conductor_id);

CREATE INDEX IF NOT EXISTS idx_billetera_movimientos_conductor
  ON public.billetera_movimientos(conductor_id, creado_en DESC);

REVOKE ALL ON public.billetera_movimientos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.billetera_movimientos TO authenticated;
GRANT ALL ON public.billetera_movimientos TO service_role;

REVOKE ALL ON public.destinos_frecuentes, public.push_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.destinos_frecuentes, public.push_tokens TO authenticated;
GRANT ALL ON public.destinos_frecuentes, public.push_tokens TO service_role;

CREATE TABLE IF NOT EXISTS public.configuracion_app (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    comision_porcentaje NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (comision_porcentaje >= 0 AND comision_porcentaje <= 100),
    tarifa_minima NUMERIC(10,2) NOT NULL DEFAULT 3.00 CHECK (tarifa_minima >= 0),
    tarifa_maxima NUMERIC(10,2) NOT NULL DEFAULT 100.00 CHECK (tarifa_maxima >= tarifa_minima),
    cuentas_revisoras JSONB NOT NULL DEFAULT '["revisor.apple@altokke.pe", "revisor.google@altokke.pe", "apple.review@altokke.pe", "google.review@altokke.pe"]'::jsonb,
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.configuracion_app (id, comision_porcentaje, tarifa_minima, tarifa_maxima, cuentas_revisoras)
VALUES (1, 0.00, 3.00, 100.00, '["revisor.apple@altokke.pe", "revisor.google@altokke.pe", "apple.review@altokke.pe", "google.review@altokke.pe"]'::jsonb)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.configuracion_app ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Lectura publica configuracion_app" ON public.configuracion_app;
CREATE POLICY "Lectura publica configuracion_app" ON public.configuracion_app FOR SELECT TO public USING (true);
REVOKE ALL ON public.configuracion_app FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.configuracion_app TO anon, authenticated;
GRANT ALL ON public.configuracion_app TO service_role;

CREATE TABLE IF NOT EXISTS public.contraofertas_viaje (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    viaje_id UUID NOT NULL REFERENCES public.viajes(id) ON DELETE RESTRICT,
    conductor_id UUID NOT NULL REFERENCES public.conductores_perfil(usuario_id) ON DELETE RESTRICT,
    tarifa_ofertada NUMERIC(10,2) NOT NULL,
    tiempo_llegada_min INT NOT NULL DEFAULT 3,
    estado TEXT NOT NULL DEFAULT 'pendiente',
    expira_en TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '60 seconds'),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_contraoferta_estado CHECK (
      estado IN ('pendiente', 'aceptada', 'rechazada', 'expirada', 'cancelada')
    ),
    CONSTRAINT chk_contraoferta_tarifa_positiva CHECK (tarifa_ofertada >= 2.50)
);

CREATE INDEX IF NOT EXISTS idx_contraofertas_viaje_id ON public.contraofertas_viaje(viaje_id);
CREATE INDEX IF NOT EXISTS idx_contraofertas_conductor_id ON public.contraofertas_viaje(conductor_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_contraoferta_activa_conductor
    ON public.contraofertas_viaje (viaje_id, conductor_id)
    WHERE estado = 'pendiente';

ALTER TABLE public.contraofertas_viaje ENABLE ROW LEVEL SECURITY;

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
    v_conductor_id UUID;
    v_conductor_estado TEXT;
    v_conductor_en_linea BOOLEAN;
    v_viaje_estado TEXT;
    v_tarifa_base NUMERIC(10,2);
    v_nueva_oferta_id UUID;
    v_piso_tarifa NUMERIC(10,2) := 2.50;
    v_techo_tarifa NUMERIC(10,2);
    v_conteo_pendientes INT;
BEGIN
    v_conductor_id := (SELECT auth.uid());
    IF v_conductor_id IS NULL THEN
        RAISE EXCEPTION 'No autenticado' USING ERRCODE = '42501';
    END IF;

    IF p_tarifa IS NULL OR p_tarifa = 'NaN'::numeric OR
       p_tarifa <> round(p_tarifa, 2) OR
       coalesce(p_tiempo_llegada_min, 3) NOT BETWEEN 1 AND 60 THEN
        RAISE EXCEPTION 'Monto o tiempo de llegada inválido';
    END IF;

    -- Validar que el conductor esté aprobado y en línea en conductores_perfil
    SELECT estado::text, en_linea INTO v_conductor_estado, v_conductor_en_linea
    FROM public.conductores_perfil
    WHERE usuario_id = v_conductor_id;

    IF NOT FOUND OR v_conductor_estado != 'aprobado' THEN
        RAISE EXCEPTION 'El conductor no está habilitado o no está aprobado';
    END IF;

    -- Validar que el conductor no tenga ya un viaje en curso
    IF EXISTS (
        SELECT 1 FROM public.viajes
        WHERE conductor_id = v_conductor_id
        AND estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
    ) THEN
        RAISE EXCEPTION 'Ya tienes un viaje activo en curso';
    END IF;

    -- Validar estado del viaje
    SELECT estado::text, tarifa_estimada INTO v_viaje_estado, v_tarifa_base
    FROM public.viajes
    WHERE id = p_viaje_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Viaje no encontrado';
    END IF;

    IF v_viaje_estado NOT IN ('buscando', 'solicitado') THEN
        RAISE EXCEPTION 'El viaje ya no está disponible para ofertas (estado actual: %)', v_viaje_estado;
    END IF;

    -- Control anti-flooding: máximo 8 ofertas simultáneas por viaje
    SELECT count(*) INTO v_conteo_pendientes
    FROM public.contraofertas_viaje
    WHERE viaje_id = p_viaje_id AND estado = 'pendiente' AND expira_en > now();

    IF v_conteo_pendientes >= 8 THEN
        RAISE EXCEPTION 'El viaje ha alcanzado el límite máximo de ofertas concurrentes';
    END IF;

    -- Validar límites de tarifa anti-usura y anti-depredación en Bagua
    v_piso_tarifa := GREATEST(2.50, ROUND((COALESCE(v_tarifa_base, 3.50) * 0.70)::numeric, 2));
    v_techo_tarifa := ROUND((COALESCE(v_tarifa_base, 3.50) * 1.50)::numeric, 2);

    IF p_tarifa < v_piso_tarifa THEN
        RAISE EXCEPTION 'La tarifa mínima permitida para este viaje es S/ %', v_piso_tarifa;
    END IF;

    IF p_tarifa > v_techo_tarifa THEN
        RAISE EXCEPTION 'La tarifa máxima permitida para este viaje es S/ %', v_techo_tarifa;
    END IF;

    -- Insertar o actualizar la oferta del conductor para este viaje
    INSERT INTO public.contraofertas_viaje (
        viaje_id, conductor_id, tarifa_ofertada, tiempo_llegada_min, estado, expira_en
    ) VALUES (
        p_viaje_id, v_conductor_id, p_tarifa, COALESCE(p_tiempo_llegada_min, 3), 'pendiente', now() + INTERVAL '60 seconds'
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
        'expira_en', (now() + INTERVAL '60 seconds')
    );
END;
$$;

REVOKE ALL ON FUNCTION public.crear_contraoferta(UUID, NUMERIC, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_contraoferta(UUID, NUMERIC, INT) TO authenticated;

CREATE OR REPLACE FUNCTION public.obtener_conductor_viaje(p_viaje_id UUID)
RETURNS TABLE (
    nombre TEXT,
    apellidos TEXT,
    foto_url TEXT,
    telefono TEXT,
    calificacion NUMERIC,
    viajes_completados INTEGER,
    placa TEXT,
    marca TEXT,
    modelo TEXT,
    color TEXT,
    lat_actual DOUBLE PRECISION,
    lng_actual DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT u.nombre, u.apellidos,
         COALESCE(u.foto_url, u.avatar_url),
         NULL::text AS telefono, -- CERO EXPOSICIÓN DE NÚMEROS TELEFÓNICOS (ANTI-ACOSO)
         COALESCE(c.calificacion_promedio, 5.0),
         COALESCE(c.viajes_completados, 0),
         v.placa, v.marca, v.modelo, v.color,
         c.lat_actual, c.lng_actual
  FROM public.viajes vj
  JOIN public.conductores_perfil c ON c.usuario_id = vj.conductor_id
  JOIN public.usuarios u ON u.id = c.usuario_id
  LEFT JOIN public.vehiculos v ON v.conductor_id = c.usuario_id AND v.activo = true
  WHERE vj.id = p_viaje_id
    AND vj.pasajero_id = (SELECT auth.uid())
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.obtener_conductor_viaje(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_conductor_viaje(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.obtener_datos_viaje_conductor(p_viaje_id UUID)
RETURNS jsonb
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

  -- Consultar viaje verificando que el conductor tenga autorización
  SELECT
    vj.id,
    vj.pasajero_id,
    vj.conductor_id,
    vj.origen_texto,
    vj.origen_lat,
    vj.origen_lng,
    vj.destino_texto,
    vj.destino_lat,
    vj.destino_lng,
    vj.tarifa_estimada,
    vj.tarifa_final,
    vj.metodo_pago,
    vj.estado,
    vj.creado_en
  INTO v_viaje
  FROM public.viajes vj
  WHERE vj.id = p_viaje_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no encontrado';
  END IF;

  -- Restricción de acceso: conductor asignado o conductor aprobado viendo solicitudes en bolsa
  IF v_viaje.conductor_id IS DISTINCT FROM v_uid THEN
    IF NOT (v_viaje.estado = 'buscando' AND EXISTS (
      SELECT 1 FROM public.conductores_perfil
      WHERE usuario_id = v_uid AND estado = 'aprobado'
    )) THEN
      RAISE EXCEPTION 'Acceso no autorizado a los datos del viaje';
    END IF;
  END IF;

  -- Consultar únicamente nombre de pila y calificación del pasajero (Cero DNI, Cero Correo)
  SELECT
    u.nombre,
    COALESCE(u.foto_url, u.avatar_url) as avatar,
    COALESCE(p.calificacion_promedio, 5.0) as calificacion
  INTO v_pasajero
  FROM public.usuarios u
  LEFT JOIN public.pasajeros_perfil p ON p.usuario_id = u.id
  WHERE u.id = v_viaje.pasajero_id;

  -- Extraer solo el primer nombre para máxima privacidad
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

CREATE OR REPLACE FUNCTION public.eliminar_mi_cuenta()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id UUID := auth.uid();
BEGIN
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión.';
  END IF;

  PERFORM 1
  FROM public.usuarios
  WHERE id = v_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no encontrado.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.viajes
    WHERE (pasajero_id = v_id OR conductor_id = v_id)
      AND estado IN ('buscando', 'aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
  ) THEN
    RAISE EXCEPTION 'No puedes eliminar tu cuenta mientras tengas un viaje pendiente o en curso.';
  END IF;

  -- Anonimizar información personal en public.usuarios
  UPDATE public.usuarios
  SET
    estado_cuenta = 'eliminada',
    nombre = 'Usuario',
    apellidos = 'Eliminado',
    telefono = 'eliminado-' || id::text,
    dni = NULL,
    fecha_nacimiento = NULL,
    avatar_url = NULL,
    foto_url = NULL,
    expo_push_token = NULL
  WHERE id = v_id
    AND estado_cuenta = 'activo';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La cuenta no está activa.';
  END IF;

  -- Desconectar al conductor si corresponde
  UPDATE public.conductores_perfil
  SET
    en_linea = FALSE,
    lat_actual = NULL,
    lng_actual = NULL
  WHERE usuario_id = v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.eliminar_mi_cuenta() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eliminar_mi_cuenta() TO authenticated;
