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
  asignacion: string | null,
  metrosMinimos = 50,
  msMinimos = 15000
): PuntoMapa | null {
  const [ancla, setAncla] = useState<{ asignacion: string; punto: PuntoMapa; hora: number } | null>(null);
  const anclaRef = useRef<typeof ancla>(null);

  const latitud = punto?.latitude;
  const longitud = punto?.longitude;

  useEffect(() => {
    if (!asignacion || latitud === undefined || longitud === undefined) {
      anclaRef.current = null;
      let activo = true;
      queueMicrotask(() => {
        if (activo) setAncla(null);
      });
      return () => {
        activo = false;
      };
    }

    const nuevo = { latitude: latitud, longitude: longitud };
    const anterior = anclaRef.current;
    const ahora = Date.now();

    // El primer punto se acepta siempre; los siguientes solo si superan los dos límites.
    if (anterior?.asignacion === asignacion) {
      const metrosMovidos = distanciaKm(anterior.punto, nuevo) * 1000;
      const msPasados = ahora - anterior.hora;
      if (metrosMovidos < metrosMinimos || msPasados < msMinimos) return;
    }

    const siguiente = { asignacion, punto: nuevo, hora: ahora };
    anclaRef.current = siguiente;
    setAncla(siguiente);
  }, [asignacion, latitud, longitud, metrosMinimos, msMinimos]);

  return punto && ancla?.asignacion === asignacion ? ancla.punto : null;
}
