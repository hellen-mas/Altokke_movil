-- Devuelve un vehículo solo cuando la relación con el conductor permite identificarlo.
CREATE OR REPLACE FUNCTION public.obtener_conductor_viaje(p_viaje_id uuid)
RETURNS TABLE (
    nombre text,
    apellidos text,
    foto_url text,
    telefono text,
    calificacion numeric,
    viajes_completados integer,
    placa text,
    marca text,
    modelo text,
    color text,
    lat_actual double precision,
    lng_actual double precision
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.nombre, u.apellidos,
         COALESCE(u.foto_url, u.avatar_url),
         NULL::text AS telefono,
         COALESCE(c.calificacion_promedio, 5.0), COALESCE(c.viajes_completados, 0),
         v.placa, v.marca, v.modelo, v.color,
         c.lat_actual, c.lng_actual
  FROM public.viajes vj
  JOIN public.conductores_perfil c ON c.usuario_id = vj.conductor_id
  JOIN public.usuarios u ON u.id = c.usuario_id
  LEFT JOIN LATERAL (
    SELECT veh.placa, veh.marca, veh.modelo, veh.color
    FROM public.vehiculos veh
    WHERE veh.conductor_id = c.usuario_id
      AND (
        (veh.activo AND (SELECT count(*) FROM public.vehiculos activos
          WHERE activos.conductor_id = c.usuario_id AND activos.activo) = 1)
        OR (SELECT count(*) FROM public.vehiculos registrados
          WHERE registrados.conductor_id = c.usuario_id) = 1
      )
    LIMIT 1
  ) v ON true
  WHERE vj.id = p_viaje_id
    AND vj.pasajero_id = (SELECT auth.uid())
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.obtener_conductor_viaje(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_conductor_viaje(uuid) TO authenticated;
