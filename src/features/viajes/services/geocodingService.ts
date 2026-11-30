export interface DireccionGeocodificada {
  nombreLegible: string;
  calle: string;
  barrio: string;
  ciudad: string;
  coordenadas: { lat: number; lon: number };
}

const USER_AGENT = "AltokkeMovil/1.0 (contacto@altokke.pe)";

type PhotonLugar = {
  geometry?: { coordinates?: number[] };
  properties?: {
    osm_id?: string | number;
    name?: string;
    street?: string;
    district?: string;
    suburb?: string;
    city?: string;
    state?: string;
  };
};

type LugarNominatim = {
  place_id?: string | number;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
};

type UbicacionBusqueda = { latitude: number; longitude: number };

// Caché en memoria para evitar saturar peticiones en sitios frecuentes
const geocodeCache = new Map<string, DireccionGeocodificada>();

/**
 * Servicio de geocodificación inversa 100% gratuito (sin tarjeta bancaria).
 * Emplea Photon (Komoot) con fallback en OpenStreetMap Nominatim.
 */
export async function obtenerDireccionInversa(
  lat: number,
  lon: number
): Promise<DireccionGeocodificada> {
  const claveCache = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  if (geocodeCache.has(claveCache)) {
    const enCache = geocodeCache.get(claveCache);
    if (enCache) return enCache;
  }

  // 1. Intento primario: Photon Komoot (ElasticSearch OSM, alta tolerancia a tildes)
  const controllerPhoton = new AbortController();
  const timeoutPhoton = setTimeout(() => controllerPhoton.abort(), 4000);
  try {
    const res = await fetch(
      `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}`,
      {
        headers: { Accept: "application/json" },
        signal: controllerPhoton.signal,
      }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.features && data.features.length > 0) {
        const props = data.features[0].properties || {};
        const calle = props.street || props.name || "Calle sin nombre";
        const ciudad = props.city || props.state || "";
        const barrio = props.district || props.suburb || ciudad || "Zona sin nombre";
        const resultado: DireccionGeocodificada = {
          nombreLegible: `${calle}, ${barrio}`,
          calle,
          barrio,
          ciudad,
          coordenadas: { lat, lon },
        };
        geocodeCache.set(claveCache, resultado);
        return resultado;
      }
    }
  } catch (err) {
    console.warn("Photon no disponible, activando fallback Nominatim:", err);
  } finally {
    clearTimeout(timeoutPhoton);
  }

  // 2. Intento secundario: OpenStreetMap Nominatim con User-Agent institucional
  const controllerNominatim = new AbortController();
  const timeoutNominatim = setTimeout(() => controllerNominatim.abort(), 4000);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
      {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
        signal: controllerNominatim.signal,
      }
    );
    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const ciudad =
        addr.city || addr.town || addr.village || addr.municipality ||
        addr.county || addr.state || addr.country || "";
      const calle =
        addr.road || addr.pedestrian || addr.suburb ||
        (data.display_name ? data.display_name.split(",")[0] : "Ubicación sin calle");
      const barrio = addr.neighbourhood || addr.suburb || ciudad || "Zona sin nombre";
      const resultado: DireccionGeocodificada = {
        nombreLegible: `${calle}, ${barrio}`,
        calle,
        barrio,
        ciudad,
        coordenadas: { lat, lon },
      };
      geocodeCache.set(claveCache, resultado);
      return resultado;
    }
  } catch (err) {
    console.warn("Nominatim no disponible, utilizando coordenadas de respaldo:", err);
  } finally {
    clearTimeout(timeoutNominatim);
  }

  // Fallback garantizado sin red
  return {
    nombreLegible: `Ubicación GPS (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
    calle: "Ubicación en mapa",
    barrio: "Zona sin nombre",
    ciudad: "",
    coordenadas: { lat, lon },
  };
}

export interface LugarBuscado {
  id: string;
  nombre: string;
  detalle: string;
  coordenadas: {
    latitude: number;
    longitude: number;
  };
}

/**
 * Busca lugares sin limitar el resultado a Bagua ni a un país concreto.
 * La ubicación actual solo se usa como preferencia en los resultados cercanos.
 */
export async function buscarLugares(
  termino: string,
  ubicacion?: UbicacionBusqueda
): Promise<LugarBuscado[]> {
  const query = termino.trim();
  if (!query || query.length < 2) return [];

  // 1. Photon ordena cerca de la ubicación actual, pero permite resultados globales.
  const controllerPhoton = new AbortController();
  const timeoutPhoton = setTimeout(() => controllerPhoton.abort(), 4000);

  try {
    const parametrosPhoton = new URLSearchParams({ q: query, limit: "8" });
    if (
      ubicacion &&
      Number.isFinite(ubicacion.latitude) &&
      Number.isFinite(ubicacion.longitude)
    ) {
      parametrosPhoton.set("lat", String(ubicacion.latitude));
      parametrosPhoton.set("lon", String(ubicacion.longitude));
    }
    const res = await fetch(
      `https://photon.komoot.io/api/?${parametrosPhoton.toString()}`,
      {
        headers: { Accept: "application/json" },
        signal: controllerPhoton.signal,
      }
    );
    if (res.ok) {
      const data = (await res.json()) as { features?: PhotonLugar[] };
      if (data?.features && Array.isArray(data.features) && data.features.length > 0) {
        const lugares = data.features.flatMap((f, idx) => {
          const coords = f?.geometry?.coordinates;
          if (!Array.isArray(coords) || !Number.isFinite(coords[0]) || !Number.isFinite(coords[1])) return [];
          const props = f.properties || {};
          const nombre = props.name || props.street || query;
          const detalle = [props.street, props.district || props.suburb, props.city || props.state]
            .filter(Boolean)
            .join(", ") || "Ubicación seleccionada";

          return [{
            id: `photon-${props.osm_id || idx}-${coords[0]}`,
            nombre,
            detalle,
            coordenadas: {
              latitude: Number(coords[1]),
              longitude: Number(coords[0]),
            },
          }];
        });
        if (lugares.length > 0) return lugares;
      }
    }
  } catch (err) {
    console.warn("Aviso al consultar Photon forward:", err);
  } finally {
    clearTimeout(timeoutPhoton);
  }

  // 2. Fallback Nominatim
  const controllerNominatim = new AbortController();
  const timeoutNominatim = setTimeout(() => controllerNominatim.abort(), 4000);

  try {
    const parametrosNominatim = new URLSearchParams({
      format: "jsonv2",
      q: query,
      limit: "8",
      addressdetails: "1",
    });
    if (
      ubicacion &&
      Number.isFinite(ubicacion.latitude) &&
      Number.isFinite(ubicacion.longitude)
    ) {
      const delta = 0.25;
      parametrosNominatim.set(
        "viewbox",
        `${ubicacion.longitude - delta},${ubicacion.latitude + delta},${ubicacion.longitude + delta},${ubicacion.latitude - delta}`
      );
      parametrosNominatim.set("bounded", "0");
    }

    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${parametrosNominatim.toString()}`,
      {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
        signal: controllerNominatim.signal,
      }
    );
    if (res.ok) {
      const data = (await res.json()) as LugarNominatim[];
      if (Array.isArray(data) && data.length > 0) {
        return data.map((item, idx) => {
          const partes = (item.display_name || "").split(",");
          const nombre = item.name || partes[0]?.trim() || query;
          const detalle = partes.slice(1, 4).join(",").trim() || "Ubicación seleccionada";

          return {
            id: `nominatim-${item.place_id || idx}`,
            nombre,
            detalle,
            coordenadas: {
              latitude: Number(item.lat),
              longitude: Number(item.lon),
            },
          };
        });
      }
    }
  } catch (err) {
    console.warn("Aviso al consultar Nominatim search:", err);
  } finally {
    clearTimeout(timeoutNominatim);
  }

  return [];
}
