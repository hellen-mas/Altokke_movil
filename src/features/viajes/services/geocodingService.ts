export interface DireccionGeocodificada {
  nombreLegible: string;
  calle: string;
  barrio: string;
  ciudad: string;
  coordenadas: { lat: number; lon: number };
}

type Punto = { latitude: number; longitude: number };
export interface LugarBuscado {
  id: string;
  nombre: string;
  detalle: string;
  coordenadas: Punto;
}

export function coordenadasValidas(punto: Punto) {
  return Number.isFinite(punto.latitude) && Number.isFinite(punto.longitude) &&
    Math.abs(punto.latitude) <= 90 && Math.abs(punto.longitude) <= 180;
}

export function leerCoordenadas(texto: string) {
  const entrada = texto.trim();
  if (!/^[+\-\d.,;\s]+$/.test(entrada) || !/[,;\s]/.test(entrada)) return { tipo: "texto" } as const;
  const partes = entrada.includes(";") ? entrada.split(";").map((p) => p.replace(",", "."))
    : entrada.includes(",") ? entrada.split(",") : entrada.split(/\s+/);
  if (partes.length !== 2 || partes.some((p) => !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(p.trim()))) {
    return { tipo: "invalida" } as const;
  }
  const punto = { latitude: Number(partes[0]), longitude: Number(partes[1]) };
  return coordenadasValidas(punto) ? { tipo: "punto", punto } as const : { tipo: "invalida" } as const;
}

export function crearCacheLru<T>(ttl = 120000, limite = 50, ahora = Date.now) {
  const datos = new Map<string, { valor: T; vence: number }>();
  return {
    leer(clave: string) {
      const entrada = datos.get(clave);
      if (!entrada) return undefined;
      datos.delete(clave);
      if (entrada.vence <= ahora()) return undefined;
      datos.set(clave, entrada);
      return entrada.valor;
    },
    limpiar: () => datos.clear(),
    guardar(clave: string, valor: T) {
      datos.delete(clave);
      datos.set(clave, { valor, vence: ahora() + ttl });
      if (datos.size > limite) {
        const anterior = datos.keys().next();
        if (!anterior.done) datos.delete(anterior.value);
      }
    },
  };
}

export class ErrorBusqueda extends Error {
  readonly tipo: "timeout" | "limite" | "servidor" | "conexion" | "coordenadas";

  constructor(tipo: ErrorBusqueda["tipo"]) {
    super({
      timeout: "La búsqueda tardó demasiado. Inténtalo de nuevo.",
      limite: "Hay muchas búsquedas en este momento. Espera un poco antes de reintentar.",
      servidor: "El servicio de búsqueda no está disponible. Inténtalo de nuevo.",
      conexion: "No se pudo buscar. Revisa tu conexión e inténtalo de nuevo.",
      coordenadas: "Ingresa latitud de −90 a 90 y longitud de −180 a 180.",
    }[tipo]);
    this.tipo = tipo;
  }
}

async function descargar(url: string, signal?: AbortSignal): Promise<unknown> {
  if (signal?.aborted) throw new Error("Consulta cancelada");
  const control = new AbortController();
  let cancelar: (() => void) | undefined;
  let limite: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      new Promise<never>((_, rechazar) => {
        cancelar = () => { control.abort(); rechazar(new Error("Consulta cancelada")); };
        signal?.addEventListener("abort", cancelar, { once: true });
        limite = setTimeout(() => { rechazar(new ErrorBusqueda("timeout")); control.abort(); }, 4500);
      }),
      (async () => {
        const respuesta = await fetch(url, { signal: control.signal, headers: { Accept: "application/json" } });
        if (!respuesta.ok) throw new ErrorBusqueda(respuesta.status === 429 ? "limite"
          : respuesta.status >= 500 ? "servidor" : "conexion");
        return respuesta.json();
      })(),
    ]);
  } catch (error) {
    if (signal?.aborted || error instanceof ErrorBusqueda) throw error;
    throw new ErrorBusqueda("conexion");
  } finally {
    clearTimeout(limite);
    if (cancelar) signal?.removeEventListener("abort", cancelar);
  }
}

function objeto(valor: unknown): Record<string, unknown> {
  return valor && typeof valor === "object" && !Array.isArray(valor) ? valor as Record<string, unknown> : {};
}

const texto = (valor: unknown) => typeof valor === "string" ? valor.trim() : "";
const cacheBusqueda = crearCacheLru<LugarBuscado[]>();
const cacheInversa = crearCacheLru<DireccionGeocodificada>();
let generacionCache = 0;

export function limpiarCachesGeocodificacion() {
  generacionCache++;
  cacheBusqueda.limpiar();
  cacheInversa.limpiar();
}

export async function obtenerDireccionInversa(lat: number, lon: number, signal?: AbortSignal): Promise<DireccionGeocodificada> {
  if (!coordenadasValidas({ latitude: lat, longitude: lon })) throw new ErrorBusqueda("coordenadas");
  if (signal?.aborted) throw new Error("Consulta cancelada");
  const generacion = generacionCache;
  const clave = `${lat},${lon}`;
  const cache = cacheInversa.leer(clave);
  if (cache) return cache;
  const respaldo = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  try {
    const { features } = objeto(await descargar(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}`, signal));
    const props = objeto(objeto(Array.isArray(features) ? features[0] : null).properties);
    const calle = texto(props.street) || texto(props.name);
    const ciudad = texto(props.city) || texto(props.state);
    const barrio = texto(props.district) || texto(props.suburb);
    const nombreLegible = [...new Set([calle, barrio, ciudad].filter(Boolean))].join(", ");
    if (nombreLegible) {
      const resultado = { nombreLegible, calle, barrio, ciudad, coordenadas: { lat, lon } };
      if (generacionCache === generacion) cacheInversa.guardar(clave, resultado);
      return resultado;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  return { nombreLegible: respaldo, calle: "", barrio: "", ciudad: "", coordenadas: { lat, lon } };
}

export async function buscarLugares(termino: string, ubicacion?: Punto, signal?: AbortSignal): Promise<LugarBuscado[]> {
  if (signal?.aborted) throw new Error("Consulta cancelada");
  const generacion = generacionCache;
  const query = termino.trim();
  if (query.length < 2) return [];
  const coordenadas = leerCoordenadas(query);
  if (coordenadas.tipo === "invalida") throw new ErrorBusqueda("coordenadas");
  if (coordenadas.tipo === "punto") {
    const { latitude, longitude } = coordenadas.punto;
    const direccion = await obtenerDireccionInversa(latitude, longitude, signal);
    return [{ id: `gps-${latitude}-${longitude}`, nombre: direccion.calle || "Coordenadas",
      detalle: direccion.nombreLegible, coordenadas: coordenadas.punto }];
  }

  const parametros = new URLSearchParams({ q: query, limit: "8" });
  if (ubicacion && coordenadasValidas(ubicacion)) {
    parametros.set("lat", String(ubicacion.latitude));
    parametros.set("lon", String(ubicacion.longitude));
  }
  const clave = parametros.toString();
  const cache = cacheBusqueda.leer(clave);
  if (cache) return cache;

  const { features } = objeto(await descargar(`https://photon.komoot.io/api/?${clave}`, signal));
  if (!Array.isArray(features)) throw new ErrorBusqueda("servidor");
  const lugares = new Map<string, LugarBuscado>();
  for (const feature of features) {
    const { geometry, properties } = objeto(feature);
    const { coordinates } = objeto(geometry);
    if (!Array.isArray(coordinates) || typeof coordinates[0] !== "number" || typeof coordinates[1] !== "number") continue;
    const [longitude, latitude] = coordinates;
    if (!coordenadasValidas({ latitude, longitude })) continue;
    const props = objeto(properties);
    const nombre = texto(props.name) || texto(props.street) || query;
    const detalle = [texto(props.street), texto(props.district) || texto(props.suburb), texto(props.city) || texto(props.state)]
      .filter(Boolean).join(", ") || "Ubicación seleccionada";
    const id = `photon-${props.osm_type ?? ""}-${props.osm_id ?? ""}-${latitude}-${longitude}`;
    lugares.set(id, { id, nombre, detalle, coordenadas: { latitude, longitude } });
  }
  const resultado = [...lugares.values()];
  if (features.length && !resultado.length) throw new ErrorBusqueda("servidor");
  if (generacionCache === generacion) cacheBusqueda.guardar(clave, resultado);
  return resultado;
}
