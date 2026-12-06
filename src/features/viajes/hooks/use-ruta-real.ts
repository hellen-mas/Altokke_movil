import { useEffect, useEffectEvent, useState } from "react";
import { calcularRutaMototaxi, claveRuta } from "@/features/viajes/services/routingService";
import type { PuntoMapa } from "@/features/viajes/types/tiposMapa";

export interface RutaReal {
  // Puntos de la ruta para dibujar en el mapa
  ruta: PuntoMapa[];
  // true si OSRM falló y se muestra una línea recta aproximada
  esRespaldo: boolean;
  // true mientras se espera la respuesta de OSRM
  cargando: boolean;
}

interface RutaGuardada {
  clave: string;
  ruta: PuntoMapa[];
  esRespaldo: boolean;
}

/**
 * Pide a OSRM la ruta por las calles entre origen y destino (P-06).
 * Mientras llega la respuesta devuelve una línea recta entre los dos puntos.
 */
export function useRutaReal(
  origen: PuntoMapa | null | undefined,
  destino: PuntoMapa | null | undefined
): RutaReal {
  const clave = origen && destino ? claveRuta(origen, destino) : null;
  const [guardada, setGuardada] = useState<RutaGuardada | null>(null);

  const solicitar = useEffectEvent((claveActual: string, signal: AbortSignal) => {
    if (!origen || !destino) return;
    void calcularRutaMototaxi(origen, destino, signal)
      .then((resultado) => {
        if (!signal.aborted) {
          setGuardada({
            clave: claveActual,
            ruta: resultado.coordenadasRuta,
            esRespaldo: resultado.esRespaldo,
          });
        }
      })
      .catch(() => {
        if (!signal.aborted) {
          setGuardada({ clave: claveActual, ruta: [origen, destino], esRespaldo: true });
        }
      });
  });

  useEffect(() => {
    if (!clave) return;
    const controller = new AbortController();
    solicitar(clave, controller.signal);
    return () => controller.abort();
  }, [clave]);

  if (!origen || !destino) {
    return { ruta: [], esRespaldo: false, cargando: false };
  }

  // Solo se usa la ruta guardada si corresponde al origen y destino actuales.
  if (guardada && guardada.clave === clave) {
    return { ruta: guardada.ruta, esRespaldo: guardada.esRespaldo, cargando: false };
  }

  return { ruta: [origen, destino], esRespaldo: false, cargando: true };
}
