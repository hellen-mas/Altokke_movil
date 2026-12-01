-- Habilita los formatos del chat y permite marcar mensajes recibidos como leídos.
GRANT INSERT(viaje_id, remitente_id, contenido, tipo, audio_url, duracion_segundos)
  ON public.mensajes_viaje TO authenticated;
-- Todas las políticas permisivas deben respetar la misma condición de envío.
DROP POLICY IF EXISTS altokke_mensajes_solo_viaje_activo ON public.mensajes_viaje;
CREATE POLICY altokke_mensajes_solo_viaje_activo
ON public.mensajes_viaje AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
  remitente_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.viajes v
    WHERE v.id = mensajes_viaje.viaje_id
      AND (v.pasajero_id = (SELECT auth.uid()) OR v.conductor_id = (SELECT auth.uid()))
      AND v.estado IN ('aceptado', 'en_camino_origen', 'esperando_pasajero', 'en_viaje')
  )
);

GRANT UPDATE(leido) ON public.mensajes_viaje TO authenticated;
DROP POLICY IF EXISTS altokke_mensajes_update_leido ON public.mensajes_viaje;
CREATE POLICY altokke_mensajes_update_leido
ON public.mensajes_viaje FOR UPDATE TO authenticated
USING (
  remitente_id <> (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.viajes v
    WHERE v.id = mensajes_viaje.viaje_id
      AND (v.pasajero_id = (SELECT auth.uid()) OR v.conductor_id = (SELECT auth.uid()))
  )
)
WITH CHECK (
  leido IS TRUE
  AND remitente_id <> (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.viajes v
    WHERE v.id = mensajes_viaje.viaje_id
      AND (v.pasajero_id = (SELECT auth.uid()) OR v.conductor_id = (SELECT auth.uid()))
  )
);
