-- Permite reanudar el registro de conductores por correo con identidad incompleta.
-- Reversión: restaurar el cuerpo previo de completar_perfil_oauth de 20261204120000.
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
  v_conductor_email BOOLEAN;
BEGIN
  SELECT * INTO v_perfil FROM public.usuarios WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_perfil.estado_cuenta IS DISTINCT FROM 'activo' THEN
    RAISE EXCEPTION 'Cuenta no disponible' USING ERRCODE = '42501';
  END IF;

  -- La recuperación por correo solo completa la identidad de un conductor existente.
  -- El rol y el expediente se comprueban en tablas del servidor.
  v_conductor_email := p_rol IS NOT DISTINCT FROM 'conductor'
    AND v_perfil.rol = 'conductor'
    AND EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = v_uid AND raw_app_meta_data->>'provider' = 'email'
        AND email_confirmed_at IS NOT NULL
    )
    AND EXISTS (
      SELECT 1 FROM public.conductores_perfil
      WHERE usuario_id = v_uid AND estado <> 'suspendido'
    );

  IF p_rol IS NULL OR p_rol NOT IN ('conductor', 'pasajero') OR (
    NOT v_conductor_email AND NOT EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = v_uid
        AND (
          raw_app_meta_data->>'provider' IN ('google', 'apple')
          OR coalesce(raw_app_meta_data->'providers', '[]'::jsonb) ?| ARRAY['google', 'apple']
        )
    )
  ) THEN
    RAISE EXCEPTION 'La cuenta no permite completar este perfil' USING ERRCODE = '42501';
  END IF;

  IF v_perfil.dni IS NOT NULL THEN
    IF v_perfil.dni = p_dni AND v_perfil.rol::text = p_rol THEN RETURN; END IF;
    RAISE EXCEPTION 'El perfil ya fue registrado' USING ERRCODE = '42501';
  END IF;

  IF NOT v_conductor_email AND v_perfil.rol IS DISTINCT FROM 'pasajero'::public.rol_usuario THEN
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
        fecha_nacimiento = CASE
          WHEN v_conductor_email THEN coalesce(p_fecha_nacimiento, v_perfil.fecha_nacimiento)
          ELSE p_fecha_nacimiento
        END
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
