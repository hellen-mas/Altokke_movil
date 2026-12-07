// Reglas para saber en qué situación está el conductor.
// Son funciones puras (sin React ni Supabase) para poder probarlas con node --test.
import type { conductorService } from "@/features/conductores/services/conductorService";

export type ViajeConductor = NonNullable<
  Awaited<ReturnType<typeof conductorService.obtenerViajeActivoConductor>>
>;

export type RecuperacionViaje = {
  activo: ViajeConductor | null;
  cobroPendiente: ViajeConductor | null;
};

export type EstadoRecuperacion = "cargando" | "error" | "activo" | "cobro" | "ninguno";

const ESTADOS_ACTIVOS = ["aceptado", "en_camino_origen", "esperando_pasajero", "en_viaje"];

/**
 * La carrera vigente tiene prioridad sobre el cobro. Un viaje ya conocido se conserva
 * aunque falle la consulta; "ninguno" solo se afirma con una respuesta válida.
 */
export function resolverEstadoViaje(
  datos: RecuperacionViaje | undefined,
  hayError: boolean
): EstadoRecuperacion {
  if (datos?.activo) return "activo";
  if (datos?.cobroPendiente) return "cobro";
  if (hayError) return "error";
  return datos ? "ninguno" : "cargando";
}

/** Quita un viaje (cancelado o ya cobrado) de donde estuviera. */
export function quitarViaje(datos: RecuperacionViaje, viajeId: string): RecuperacionViaje {
  return {
    activo: datos.activo?.id === viajeId ? null : datos.activo,
    cobroPendiente: datos.cobroPendiente?.id === viajeId ? null : datos.cobroPendiente,
  };
}

// Orden de las etapas de una carrera: nunca se vuelve a una anterior
const ETAPAS = [...ESTADOS_ACTIVOS, "finalizado"];

/** true si la versión que llega es más antigua que la que ya se tiene (respuesta atrasada). */
function esRetroceso(datos: RecuperacionViaje, viaje: ViajeConductor): boolean {
  const actual = [datos.activo, datos.cobroPendiente].find((v) => v?.id === viaje.id);
  const antes = ETAPAS.indexOf(actual?.estado ?? "");
  const despues = ETAPAS.indexOf(viaje.estado ?? "");
  return despues >= 0 && despues < antes;
}

/** Ubica la versión nueva de un viaje según su estado. */
export function aplicarCambioViaje(datos: RecuperacionViaje, viaje: ViajeConductor): RecuperacionViaje {
  if (esRetroceso(datos, viaje)) return datos;
  const resto = quitarViaje(datos, viaje.id);
  if (ESTADOS_ACTIVOS.includes(viaje.estado ?? "")) return { ...resto, activo: viaje };
  if (viaje.estado === "finalizado" && viaje.pago_estado === "pendiente") {
    return { ...resto, cobroPendiente: viaje };
  }
  return resto;
}
