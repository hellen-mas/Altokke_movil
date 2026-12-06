import { useEffect, useRef, useState } from "react";
import type { PuntoMapa } from "@/features/viajes/types/tiposMapa";
import { distanciaKm } from "@/features/viajes/utils/viaje";

/**
 * Devuelve el punto recibido, pero solo lo actualiza cuando se movió al menos
 * `metrosMinimos` y pasaron al menos `msMinimos` desde la última actualización.
 * Sirve para no recalcular la ruta con OSRM cada vez que llega una posición del GPS (P-06).
 */
export function usePuntoConLimite(
  punto: PuntoMapa | null,
  metrosMinimos = 50,
  msMinimos = 15000
): PuntoMapa | null {
  const [ancla, setAncla] = useState<PuntoMapa | null>(null);
  // Se guardan en refs para compararlos sin provocar renders extra.
  const anclaRef = useRef<PuntoMapa | null>(null);
  const ultimoCambioRef = useRef(0);

  const latitud = punto?.latitude;
  const longitud = punto?.longitude;

  useEffect(() => {
    if (latitud === undefined || longitud === undefined) {
      anclaRef.current = null;
      ultimoCambioRef.current = 0;
      let activo = true;
      queueMicrotask(() => { if (activo) setAncla(null); });
      return () => { activo = false; };
    }

    const nuevo = { latitude: latitud, longitude: longitud };
    const anterior = anclaRef.current;
    const ahora = Date.now();

    // El primer punto se acepta siempre; los siguientes solo si superan los dos límites.
    if (anterior) {
      const metrosMovidos = distanciaKm(anterior, nuevo) * 1000;
      const msPasados = ahora - ultimoCambioRef.current;
      if (metrosMovidos < metrosMinimos || msPasados < msMinimos) return;
    }

    anclaRef.current = nuevo;
    ultimoCambioRef.current = ahora;
    setAncla(nuevo);
  }, [latitud, longitud, metrosMinimos, msMinimos]);

  return punto ? ancla ?? punto : null;
}
