import type { PuntoMapa } from "../types/tiposMapa";
import { calcularMinutos, calcularTarifa, distanciaKm } from "../utils/viaje.ts";

export type CoordenadaPunto = PuntoMapa;

export interface ResultadoRutaMototaxi {
  coordenadasRuta: CoordenadaPunto[];
  distanciaMetros: number;
  distanciaKm: number;
  duracionEstimadaMinutos: number;
  tarifaSugeridaPen: number;
  esRespaldo: boolean;
}

const cacheRutas = new Map<string, ResultadoRutaMototaxi>();
const LIMITE_CACHE = 30;

export function claveRuta(origen: PuntoMapa, destino: PuntoMapa) {
  return [origen.latitude, origen.longitude, destino.latitude, destino.longitude]
    .map((valor) => {
      const redondeado = valor.toFixed(5);
      return redondeado === "-0.00000" ? "0.00000" : redondeado;
    })
    .join(",");
}

type RutaOsrm = { distance?: unknown; geometry?: { coordinates?: unknown } };

function interpretarRuta(datos: unknown) {
  const respuesta = datos as { routes?: RutaOsrm[] } | null;
  const ruta = Array.isArray(respuesta?.routes) ? respuesta.routes[0] : undefined;
  const metros = ruta?.distance;
  const coords = ruta?.geometry?.coordinates;
  if (typeof metros !== "number" || !Number.isFinite(metros) || metros < 0 ||
      !Array.isArray(coords) || coords.length < 2) {
    throw new Error("La respuesta de ruta no es válida.");
  }
  const puntos = coords.map((punto) => {
    if (!Array.isArray(punto) || !Number.isFinite(punto[0]) || !Number.isFinite(punto[1]) ||
        Math.abs(punto[0]) > 180 || Math.abs(punto[1]) > 90) {
      throw new Error("La respuesta de ruta contiene un punto inválido.");
    }
    return { longitude: punto[0] as number, latitude: punto[1] as number };
  });
  return { metros, puntos };
}

function crearResultado(metros: number, puntos: PuntoMapa[], esRespaldo: boolean): ResultadoRutaMototaxi {
  const km = metros / 1000;
  return {
    coordenadasRuta: puntos,
    distanciaMetros: metros,
    distanciaKm: Number(km.toFixed(2)),
    duracionEstimadaMinutos: calcularMinutos(km, "normal"),
    tarifaSugeridaPen: calcularTarifa(km, "normal"),
    esRespaldo,
  };
}

export async function calcularRutaMototaxi(
  origen: PuntoMapa,
  destino: PuntoMapa,
  signal?: AbortSignal
): Promise<ResultadoRutaMototaxi> {
  const verificarCancelacion = () => {
    if (signal?.aborted) throw new Error("Consulta de ruta cancelada.");
  };

  verificarCancelacion();
  const clave = claveRuta(origen, destino);
  const enCache = cacheRutas.get(clave);
  if (enCache) return enCache;

  const url = `https://router.project-osrm.org/route/v1/driving/${origen.longitude},${origen.latitude};${destino.longitude},${destino.latitude}?overview=full&geometries=geojson&steps=false`;

  const consultar = async (timeoutMs: number) => {
    verificarCancelacion();
    const controller = new AbortController();
    const cancelar = () => controller.abort();
    signal?.addEventListener("abort", cancelar);
    const timeout = setTimeout(cancelar, timeoutMs);
    try {
      const respuesta = await fetch(url, { signal: controller.signal });
      if (!respuesta.ok) throw new Error(`Servidor OSRM HTTP ${respuesta.status}`);
      const datos: unknown = await respuesta.json();
      verificarCancelacion();
      return interpretarRuta(datos);
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", cancelar);
    }
  };

  try {
    let ruta;
    try {
      ruta = await consultar(5000);
    } catch {
      verificarCancelacion();
      ruta = await consultar(4000);
    }
    verificarCancelacion();
    const resultado = crearResultado(ruta.metros, ruta.puntos, false);
    if (cacheRutas.size >= LIMITE_CACHE) {
      const antigua = cacheRutas.keys().next().value;
      if (antigua !== undefined) cacheRutas.delete(antigua);
    }
    cacheRutas.set(clave, resultado);
    return resultado;
  } catch {
    verificarCancelacion();
    return crearResultado(Math.round(distanciaKm(origen, destino) * 1000), [origen, destino], true);
  }
}
