// Cuándo se rastrea al conductor y qué decirle si algo falla. Sin React, para probarlo.
import type { EstadoRecuperacion } from "./recuperacionViaje";

export type ModoGps = "viaje" | "disponible" | "apagado";

export type ProblemaGps =
  | "gps_apagado"
  | "sin_permiso"
  | "sin_permiso_bg"
  | "solo_primer_plano"
  | "sin_gps"
  | "sin_envio";

export const MENSAJES_GPS: Record<ProblemaGps, string> = {
  gps_apagado: "El GPS está apagado. Actívalo para compartir tu ubicación.",
  sin_permiso: "Falta el permiso de ubicación.",
  sin_permiso_bg: "Tu ubicación se comparte solo con la app abierta. Permite la ubicación \"Siempre\".",
  solo_primer_plano: "Mantén la app abierta: no se pudo activar el rastreo en segundo plano.",
  sin_gps: "No se pudo leer tu ubicación.",
  sin_envio: "No se pudo enviar tu ubicación: puede estar desactualizada.",
};

/** null = todavía no se sabe si hay viaje, así que no se enciende ni se apaga nada. */
export function decidirModoGps({
  userId,
  habilitado,
  estadoViaje,
  enLinea,
}: {
  userId: string | null;
  habilitado: boolean;
  estadoViaje: EstadoRecuperacion;
  enLinea: boolean;
}): ModoGps | null {
  if (!userId) return "apagado";
  if (!habilitado || estadoViaje === "cargando" || estadoViaje === "error") return null;
  if (estadoViaje === "activo") return "viaje";
  return enLinea ? "disponible" : "apagado";
}
