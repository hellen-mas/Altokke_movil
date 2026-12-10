import { supabase } from "@/shared/api/supabase";

export interface DatosOperativosViajeConductor {
  viajeId: string; pasajeroPrimerNombre: string; pasajeroAvatar: string | null;
  pasajeroCalificacion: number; origenTexto: string; origenLat: number; origenLng: number;
  destinoTexto: string; destinoLat: number; destinoLng: number; tarifa: number;
  metodoPago: string; estado: string;
}

/**
 * Consulta los datos mínimos del viaje autorizados para el conductor (P-08 / LPDP Ley 29733).
 */
export async function obtenerDatosViajeParaConductor(
  viajeId: string
): Promise<DatosOperativosViajeConductor | null> {
  if (!viajeId) return null;

  try {
    const { data, error } = await supabase.rpc("obtener_datos_viaje_conductor", {
      p_viaje_id: viajeId,
    });

    if (error || !data) {
      console.warn("Aviso RPC obtener_datos_viaje_conductor:", error?.message);
      return null;
    }

    const res = data as {
      viaje_id: string;
      pasajero_primer_nombre: string;
      pasajero_avatar: string | null;
      pasajero_calificacion: number;
      origen_texto: string;
      origen_lat: number;
      origen_lng: number;
      destino_texto: string;
      destino_lat: number;
      destino_lng: number;
      tarifa: number;
      metodo_pago: string;
      estado: string;
    };

    return {
      viajeId: res.viaje_id,
      pasajeroPrimerNombre: res.pasajero_primer_nombre || "Pasajero",
      pasajeroAvatar: res.pasajero_avatar,
      pasajeroCalificacion: Number(res.pasajero_calificacion ?? 5.0),
      origenTexto: res.origen_texto,
      origenLat: Number(res.origen_lat),
      origenLng: Number(res.origen_lng),
      destinoTexto: res.destino_texto,
      destinoLat: Number(res.destino_lat),
      destinoLng: Number(res.destino_lng),
      tarifa: Number(res.tarifa ?? 0),
      metodoPago: res.metodo_pago,
      estado: res.estado,
    };
  } catch (err: unknown) {
    console.warn("Excepción al consultar datos operativos del viaje:", err);
    return null;
  }
}
