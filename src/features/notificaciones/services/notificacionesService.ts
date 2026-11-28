import { supabase } from "@/shared/api/supabase";
import { notificarEventoPush, type PayloadPushViaje } from "@/features/viajes/services/pushNotificacionHelper";
import { configurarCanalesNotificacion } from "./canalesNotificaciones";
import { eliminarTokenPush, registrarTokenPush } from "./pushTokenService";

export { configurarCanalesNotificacion };

export async function solicitarPermisosYRegistrarPushToken(
  usuarioId: string
): Promise<string | null> {
  if (!usuarioId) return null;
  try {
    return await registrarTokenPush(usuarioId);
  } catch (error) {
    console.warn("No se pudo obtener el push token:", error);
    return null;
  }
}

export async function desregistrarPushToken(usuarioId: string): Promise<void> {
  if (!usuarioId) return;
  try {
    await eliminarTokenPush(usuarioId);
  } catch (error) {
    console.warn("Aviso al desregistrar push token:", error);
  }
}

export type TipoEventoPush = PayloadPushViaje["evento"];
export type PayloadEventoPush = PayloadPushViaje;

export async function emitirNotificacionPush(
  payload: PayloadEventoPush
): Promise<boolean> {
  notificarEventoPush(payload);
  return true;
}

/**
 * Escucha en tiempo real los cambios de los viajes del pasajero.
 * Devuelve una función para cancelar la suscripción.
 */
export function suscribirseAViajesDelPasajero(
  pasajeroId: string,
  alCambiarEstado: (viajeId: string, estado: string) => void
): () => void {
  const canal = supabase
    .channel(`canal_notificaciones_pasajero_${pasajeroId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "viajes",
        filter: `pasajero_id=eq.${pasajeroId}`,
      },
      (payload) => {
        const viaje = payload.new as { id?: string; estado?: string | null };
        if (viaje?.id && viaje?.estado) {
          alCambiarEstado(viaje.id, viaje.estado);
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(canal);
  };
}
