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
 * Servicio de trazado de rutas viales reales para mototaxis en Bagua.
 * Emplea OSRM público sin costo ni requerimiento de tarjeta de crédito.
 */
export async function calcularRutaMototaxi(
  origen: CoordenadaPunto,
  destino: CoordenadaPunto
): Promise<ResultadoRutaMototaxi> {
  const clave = claveRuta(origen, destino);
  const enCache = cacheRutas.get(clave);
  if (enCache) return enCache;

  const url = `https://router.project-osrm.org/route/v1/driving/${origen.longitude},${origen.latitude};${destino.longitude},${destino.latitude}?overview=full&geometries=geojson&steps=false`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const respuesta = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!respuesta.ok) {
      throw new Error(`Servidor OSRM respondió con estado HTTP ${respuesta.status}`);
    }

    const data = await respuesta.json();
    if (!data.routes || data.routes.length === 0) {
      throw new Error("No se encontró una ruta vial conectada.");
    }

    const ruta = data.routes[0];
    const distanciaMetros = Number(ruta.distance || 0);
    const distanciaKm = Number((distanciaMetros / 1000).toFixed(2));

    // Calibración mototaxis en Bagua: 22 km/h promedio + 2 min espera
    const duracionEstimadaMinutos = Math.max(3, Math.ceil(distanciaKm / (22 / 60)) + 2);

    // Tarifa referencial de mototaxi en Bagua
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
    clearTimeout(timeoutId);
    console.warn("Fallo al consultar OSRM, generando ruta en línea recta de respaldo:", err);

    // Fallback euclidiano seguro si el servidor público tiene micro-corte
    const distAproxKm = Number(
      (Math.sqrt(
        Math.pow((destino.latitude - origen.latitude) * 111.0, 2) +
        Math.pow((destino.longitude - origen.longitude) * 111.0, 2)
      )).toFixed(2)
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
