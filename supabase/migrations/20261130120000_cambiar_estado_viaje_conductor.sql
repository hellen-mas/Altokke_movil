-- Transiciones del flujo activo del conductor. Los pasos de cierre se gestionan
-- mediante las RPC existentes de finalización y cancelación.
ALTER TABLE public.viajes
    ADD COLUMN IF NOT EXISTS actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.viajes
    ADD COLUMN IF NOT EXISTS motivo_cancelacion TEXT,
    ADD COLUMN IF NOT EXISTS cancelado_por UUID,
    ADD COLUMN IF NOT EXISTS paga_con NUMERIC(10,2),
    ADD COLUMN IF NOT EXISTS vuelto_estimado NUMERIC(10,2),
    ADD COLUMN IF NOT EXISTS comision_altokke NUMERIC(10,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS fin_viaje TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS iniciado_en TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.cambiar_estado_viaje(
    p_viaje_id UUID,
    p_nuevo_estado TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid UUID := (SELECT auth.uid());
    v_estado_anterior TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Se requiere una sesión autenticada'
            USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.conductores_perfil AS cp
        WHERE cp.usuario_id = v_uid
          AND cp.estado = 'aprobado'::public.estado_verificacion
    ) THEN
        RAISE EXCEPTION 'Se requiere un perfil de conductor aprobado'
            USING ERRCODE = '42501';
    END IF;

    IF p_viaje_id IS NULL THEN
        RAISE EXCEPTION 'El identificador del viaje es obligatorio';
    END IF;

    IF p_nuevo_estado IS NULL OR p_nuevo_estado NOT IN (
        'en_camino_origen', 'esperando_pasajero', 'en_viaje'
    ) THEN
        RAISE EXCEPTION 'Estado solicitado inválido: use en_camino_origen, esperando_pasajero o en_viaje';
    END IF;

    SELECT v.estado::TEXT
    INTO v_estado_anterior
    FROM public.viajes AS v
    WHERE v.id = p_viaje_id
      AND v.conductor_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Viaje no encontrado o no asignado a este conductor';
    END IF;

    IF v_estado_anterior IS DISTINCT FROM p_nuevo_estado AND NOT (
        (v_estado_anterior = 'aceptado' AND p_nuevo_estado = 'en_camino_origen')
        OR (v_estado_anterior = 'en_camino_origen' AND p_nuevo_estado = 'esperando_pasajero')
        OR (v_estado_anterior = 'esperando_pasajero' AND p_nuevo_estado = 'en_viaje')
    ) THEN
        RAISE EXCEPTION 'Transicion de estado no permitida desde % hasta %',
            v_estado_anterior, p_nuevo_estado;
    END IF;

    IF v_estado_anterior IS DISTINCT FROM p_nuevo_estado THEN
        UPDATE public.viajes AS v
        SET estado = p_nuevo_estado::public.estado_viaje,
            actualizado_en = now(),
            iniciado_en = CASE
                WHEN p_nuevo_estado = 'en_viaje' THEN now()
                ELSE v.iniciado_en
            END
        WHERE v.id = p_viaje_id;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'viaje_id', p_viaje_id,
        'estado_anterior', v_estado_anterior,
        'estado_nuevo', p_nuevo_estado
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cambiar_estado_viaje(UUID, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cambiar_estado_viaje(UUID, TEXT)
    TO authenticated;

-- Mantiene el motivo y el actor de una cancelación iniciada por el pasajero.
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
        RAISE EXCEPTION 'Se requiere una sesión autenticada'
            USING ERRCODE = '42501';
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

    RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_viaje_pasajero(UUID, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_viaje_pasajero(UUID, TEXT)
    TO authenticated;

-- Habilita cambios de viajes en Realtime solo cuando la publicación existe,
-- y evita intentar agregar la tabla dos veces.
DO $$
BEGIN
    IF to_regclass('public.viajes') IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM pg_catalog.pg_publication
           WHERE pubname = 'supabase_realtime'
       )
       AND NOT EXISTS (
           SELECT 1
           FROM pg_catalog.pg_publication_tables
           WHERE pubname = 'supabase_realtime'
             AND schemaname = 'public'
             AND tablename = 'viajes'
       ) THEN
        EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.viajes';
    END IF;
END;
$$;
