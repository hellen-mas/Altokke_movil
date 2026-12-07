// Reglas del viaje en curso del conductor.
// Son funciones puras (sin React) para poder probarlas con node --test.

type Punto = { latitude: number; longitude: number };

/** El punto solo si sus coordenadas sirven; null si faltan o están fuera de rango. */
export function puntoValido(
  latitud: number | null | undefined,
  longitud: number | null | undefined
): Punto | null {
  if (typeof latitud !== "number" || typeof longitud !== "number") return null;
  // Con NaN las dos comparaciones dan false, así que también se descarta
  if (!(Math.abs(latitud) <= 90 && Math.abs(longitud) <= 180)) return null;
  if (latitud === 0 && longitud === 0) return null;
  return { latitude: latitud, longitude: longitud };
}

/** A dónde debe dirigirse el conductor en cada etapa. null = no toca navegar. */
export function metaDeNavegacion(estado: string | null | undefined): "recogida" | "destino" | null {
  if (estado === "aceptado" || estado === "en_camino_origen") return "recogida";
  return estado === "en_viaje" ? "destino" : null;
}

/** Enlace universal: abre la app de Google Maps si está instalada y, si no, la web. */
export function urlNavegacion({ latitude, longitude }: Punto): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`;
}

/** Minutos y segundos esperando desde esa fecha. null si no hay fecha válida: no se inventa. */
export function tiempoEsperando(desde: string | null | undefined, ahora: number): string | null {
  const inicio = desde ? Date.parse(desde) : NaN;
  if (Number.isNaN(inicio)) return null;
  const segundos = Math.max(0, Math.floor((ahora - inicio) / 1000));
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${dos(Math.floor(segundos / 60))}:${dos(segundos % 60)}`;
}
