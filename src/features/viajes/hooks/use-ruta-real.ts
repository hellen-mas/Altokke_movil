import { useEffect, useState } from "react";
import { calcularRutaMototaxi } from "@/features/viajes/services/routingService";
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
  // Se usan números sueltos (no los objetos) como dependencias del efecto:
  // un objeto nuevo con las mismas coordenadas no debe repetir la consulta.
  const origenLat = origen?.latitude;
  const origenLng = origen?.longitude;
  const destinoLat = destino?.latitude;
  const destinoLng = destino?.longitude;

  const clave =
    origenLat !== undefined &&
    origenLng !== undefined &&
    destinoLat !== undefined &&
    destinoLng !== undefined
      ? `${origenLat},${origenLng},${destinoLat},${destinoLng}`
      : null;

  const [guardada, setGuardada] = useState<RutaGuardada | null>(null);

  useEffect(() => {
    if (
      clave === null ||
      origenLat === undefined ||
      origenLng === undefined ||
      destinoLat === undefined ||
      destinoLng === undefined
    ) {
      return;
    }

    // Si el origen o destino cambia antes de que responda OSRM, se ignora la respuesta vieja.
    let activo = true;

    calcularRutaMototaxi(
      { latitude: origenLat, longitude: origenLng },
      { latitude: destinoLat, longitude: destinoLng }
    )
      .then((resultado) => {
        if (!activo) return;
        setGuardada({
          clave,
          ruta: resultado.coordenadasRuta,
          esRespaldo: resultado.esRespaldo,
        });
      })
      .catch((error) => {
        console.warn("No se pudo calcular la ruta:", error);
      });

    return () => {
      activo = false;
    };
  }, [clave, origenLat, origenLng, destinoLat, destinoLng]);

  if (!origen || !destino) {
    return { ruta: [], esRespaldo: false, cargando: false };
  }

  // Solo se usa la ruta guardada si corresponde al origen y destino actuales.
  if (guardada && guardada.clave === clave) {
    return { ruta: guardada.ruta, esRespaldo: guardada.esRespaldo, cargando: false };
  }

  return { ruta: [origen, destino], esRespaldo: false, cargando: true };
}
