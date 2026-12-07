export interface CoordenadaPunto {
  latitude: number;
  longitude: number;
}

export interface ResultadoRutaMototaxi {
  coordenadasRuta: CoordenadaPunto[];
  distanciaMetros: number;
  distanciaKm: number;
  duracionEstimadaMinutos: number;
  tarifaSugeridaPen: number;
  // true cuando OSRM falló y la ruta es una línea recta aproximada (hay que avisar al usuario)
  esRespaldo: boolean;
}

// Caché en memoria: si se pide otra vez la misma ruta, no se vuelve a consultar OSRM.
// Las coordenadas se redondean a 5 decimales (~1 m) para que pequeñas variaciones del GPS
// cuenten como la misma ruta. Solo se guardan rutas reales, nunca las de respaldo,
// para que la próxima vez se reintente con OSRM.
const cacheRutas = new Map<string, ResultadoRutaMototaxi>();
const LIMITE_CACHE = 30;

function claveRuta(origen: CoordenadaPunto, destino: CoordenadaPunto) {
  return [origen.latitude, origen.longitude, destino.latitude, destino.longitude]
    .map((valor) => valor.toFixed(5))
    .join(",");
}

/**
 * Servicio de trazado de rutas viales reales para viajes.
 * Emplea OSRM público con reintento automático y fallback euclidiano resiliente.
 */
export async function calcularRutaMototaxi(
  origen: CoordenadaPunto,
  destino: CoordenadaPunto
): Promise<ResultadoRutaMototaxi> {
  const clave = claveRuta(origen, destino);
  const enCache = cacheRutas.get(clave);
  if (enCache) return enCache;

  const url = `https://router.project-osrm.org/route/v1/driving/${origen.longitude},${origen.latitude};${destino.longitude},${destino.latitude}?overview=full&geometries=geojson&steps=false`;

  const intentarPeticion = async (timeoutMs: number): Promise<any> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const respuesta = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!respuesta.ok) {
        throw new Error(`Servidor OSRM HTTP ${respuesta.status}`);
      }
      return await respuesta.json();
    } catch (e) {
      clearTimeout(timeoutId);
      throw e;
    }
  };

  try {
    let data: any = null;
    try {
      data = await intentarPeticion(5000);
    } catch (primerError) {
      console.warn("Reintentando consulta a OSRM tras fallo inicial:", primerError);
      await new Promise((resolve) => setTimeout(resolve, 600));
      data = await intentarPeticion(4000);
    }

    if (!data?.routes || data.routes.length === 0) {
      throw new Error("No se encontró una ruta vial conectada.");
    }

    const ruta = data.routes[0];
    const distanciaMetros = Number(ruta.distance || 0);
    const distanciaKm = Number((distanciaMetros / 1000).toFixed(2));

    // Estimación base; se reemplaza por datos del servidor de rutas si se agregan.
    const duracionEstimadaMinutos = Math.max(3, Math.ceil(distanciaKm / (22 / 60)) + 2);

    // Tarifa referencial en soles por distancia recorrida.
    const tarifaSugeridaPen = distanciaKm <= 1.5
      ? 3.00
      : Number((3.00 + (distanciaKm - 1.5) * 1.50).toFixed(2));

    const coordenadasRuta: CoordenadaPunto[] = (ruta.geometry?.coordinates || []).map(
      (coord: [number, number]) => ({
        latitude: coord[1],
        longitude: coord[0],
      })
    );

    // Si OSRM responde sin geometría útil, se trata como fallo para usar el respaldo.
    if (coordenadasRuta.length < 2) {
      throw new Error("La ruta de OSRM no trae puntos suficientes.");
    }

    const resultado: ResultadoRutaMototaxi = {
      coordenadasRuta,
      distanciaMetros,
      distanciaKm,
      duracionEstimadaMinutos,
      tarifaSugeridaPen,
      esRespaldo: false,
    };

    // Se borra la ruta más antigua si la caché ya está llena.
    if (cacheRutas.size >= LIMITE_CACHE) {
      const masAntigua = cacheRutas.keys().next().value;
      if (masAntigua !== undefined) cacheRutas.delete(masAntigua);
    }
    cacheRutas.set(clave, resultado);

    return resultado;
  } catch (err) {
    console.warn("Fallo persistente al consultar OSRM, generando ruta de respaldo:", err);

    // Distancia de gran círculo: el cálculo plano anterior distorsionaba
    // las rutas lejos del ecuador, especialmente al comparar longitudes.
    const aRadianes = (grados: number) => (grados * Math.PI) / 180;
    const diferenciaLatitud = aRadianes(destino.latitude - origen.latitude);
    const diferenciaLongitud = aRadianes(destino.longitude - origen.longitude);
    const haversine =
      Math.sin(diferenciaLatitud / 2) ** 2 +
      Math.cos(aRadianes(origen.latitude)) *
        Math.cos(aRadianes(destino.latitude)) *
        Math.sin(diferenciaLongitud / 2) ** 2;
    const distAproxKm = Number(
      (2 * 6371 * Math.asin(Math.sqrt(Math.min(1, haversine)))).toFixed(2)
    );

    return {
      coordenadasRuta: [origen, destino],
      distanciaMetros: Math.round(distAproxKm * 1000),
      distanciaKm: distAproxKm,
      duracionEstimadaMinutos: Math.max(4, Math.ceil(distAproxKm * 3)),
      tarifaSugeridaPen: Math.max(3.00, Number((2.00 + distAproxKm * 2.26).toFixed(2))),
      esRespaldo: true,
    };
  }
}
