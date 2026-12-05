-- Consultas frecuentes verificadas sobre historiales representativos.
-- Los índices parciales cubren el subconjunto operativo sin reescribir tablas.
SET LOCAL lock_timeout = '2s';

-- Conductor: recuperar el cobro pendiente más antiguo al reabrir la app.
CREATE INDEX IF NOT EXISTS idx_viajes_cobro_pendiente_conductor
  ON public.viajes (conductor_id, creado_en)
  WHERE estado = 'finalizado' AND pago_estado = 'pendiente';

-- Chat: marcar como leídos los mensajes de la contraparte del viaje.
CREATE INDEX IF NOT EXISTS idx_mensajes_viaje_no_leidos
  ON public.mensajes_viaje (viaje_id)
  WHERE leido = false;

-- Asignación: localizar solo las ofertas pendientes del conductor ganador.
CREATE INDEX IF NOT EXISTS idx_contraofertas_conductor_pendientes
  ON public.contraofertas_viaje (conductor_id)
  WHERE estado = 'pendiente';
