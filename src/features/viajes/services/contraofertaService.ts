import { supabase } from "@/shared/api/supabase";
import { notificarEventoPush } from "./pushNotificacionHelper";
import { enviarUnaVez, interpretarSeleccion } from "../utils/operacionesViajePasajero";

let secuenciaCanalesOfertas = 0;

export interface ContraofertaViaje {
  id: string;
  viaje_id: string;
  conductor_id: string;
  tarifa_ofertada: number;
  tiempo_llegada_min: number;
  estado: "pendiente" | "aceptada" | "rechazada" | "expirada" | "cancelada";
  expira_en: string;
  creado_en: string;
  actualizado_en: string;
}

export interface CrearContraofertaInput {
  viajeId: string;
  tarifaOfertada: number;
  tiempoLlegadaMin?: number;
}

export interface ResultadoSeleccionOferta {
  success: boolean;
  viaje_id: string;
  conductor_id: string;
  tarifa_final: number;
  paga_con?: number | null;
  vuelto_estimado?: number | null;
  estado: string;
}

function idOferta(valor: unknown): valor is string {
  return typeof valor === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(valor);
}

function fechaOferta(valor: unknown): valor is string {
  return typeof valor === "string" && Number.isFinite(Date.parse(valor));
}

export const contraofertaService = {
  /**
   * Valida localmente si una contraoferta cumple con los pisos y techos de Bagua.
   */
  validarLimitesContraoferta(tarifaOfertada: number, tarifaBase: number): {
    valido: boolean;
    razon?: string;
    piso: number;
    techo: number;
  } {
    const piso = Math.max(2.5, Number((tarifaBase * 0.7).toFixed(2)));
    const techo = Number((tarifaBase * 1.5).toFixed(2));

    if (isNaN(tarifaOfertada) || tarifaOfertada <= 0) {
      return { valido: false, razon: "Tarifa inválida", piso, techo };
    }
    if (tarifaOfertada < piso) {
      return { valido: false, razon: `Monto menor al piso regulado (S/ ${piso.toFixed(2)})`, piso, techo };
    }
    if (tarifaOfertada > techo) {
      return { valido: false, razon: `Monto excede el techo permitido (S/ ${techo.toFixed(2)})`, piso, techo };
    }
    return { valido: true, piso, techo };
  },

  /**
   * Conductor envía una contraoferta regulada para un viaje solicitado.
   */
  async crearContraoferta(input: CrearContraofertaInput): Promise<{
    success: boolean;
    oferta_id?: string;
    mensaje?: string;
  }> {
    try {
      const { data, error } = await supabase.rpc("crear_contraoferta", {
        p_viaje_id: input.viajeId,
        p_tarifa: input.tarifaOfertada,
        p_tiempo_llegada_min: input.tiempoLlegadaMin ?? 3,
      });

      if (error) {
        console.warn("Aviso al crear contraoferta:", error.message);
        return { success: false, mensaje: error.message };
      }

      if (!data || typeof data !== "object" || Array.isArray(data) || data.success !== true ||
          !idOferta(data.oferta_id) || data.viaje_id !== input.viajeId ||
          typeof data.tarifa !== "number" || !Number.isFinite(data.tarifa) || data.tarifa <= 0 ||
          !fechaOferta(data.expira_en)) {
        return { success: false, mensaje: "No se pudo confirmar si se registró la contraoferta." };
      }

      // Notificación push no bloqueante al pasajero informando la propuesta
      notificarEventoPush({
        evento: "contraoferta",
        viajeId: input.viajeId,
        titulo: "¡Nueva contraoferta recibida!",
        mensaje: `Un conductor te ha propuesto S/ ${data.tarifa.toFixed(2)} por tu viaje.`,
        datosExtra: { tarifa: data.tarifa },
      });

      return { success: true, oferta_id: data.oferta_id };
    } catch (err) {
      console.warn("Excepción al crear contraoferta:", err);
      return {
        success: false,
        mensaje: err instanceof Error ? err.message : "Error al enviar contraoferta",
      };
    }
  },

  /**
   * Pasajero acepta una contraoferta con candado atómico pesimista en PostgreSQL.
   */
  async seleccionarOferta(ofertaId: string) {
    const respuesta = await enviarUnaVez((signal) => supabase.rpc("seleccionar_oferta_viaje", {
        p_oferta_id: ofertaId,
    }).retry(false).abortSignal(signal));
    return interpretarSeleccion(respuesta);
  },

  /**
   * Consulta la lista de ofertas activas para un viaje específico.
   */
  async obtenerOfertasViaje(viajeId: string, signal: AbortSignal): Promise<ContraofertaViaje[]> {
    const { data, error } = await supabase
      .from("contraofertas_viaje")
      .select("*")
      .eq("viaje_id", viajeId)
      .eq("estado", "pendiente")
      .gt("expira_en", new Date().toISOString())
      .order("tarifa_ofertada", { ascending: true })
      .abortSignal(signal);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Lista de contraofertas inválida.");
    return data.map((oferta) => {
      if (!oferta || !idOferta(oferta.id) || oferta.viaje_id !== viajeId || !idOferta(oferta.conductor_id) ||
          oferta.estado !== "pendiente" || !Number.isFinite(oferta.tarifa_ofertada) || oferta.tarifa_ofertada <= 0 ||
          !Number.isInteger(oferta.tiempo_llegada_min) || oferta.tiempo_llegada_min < 1 || oferta.tiempo_llegada_min > 60 ||
          !fechaOferta(oferta.expira_en) || !fechaOferta(oferta.creado_en) || !fechaOferta(oferta.actualizado_en)) {
        throw new Error("Contraoferta inválida.");
      }
      return { ...oferta, estado: oferta.estado };
    });
  },

  /**
   * Suscripción Realtime a las ofertas de un viaje.
   */
  suscribirOfertas(viajeId: string, onUpdate: () => void, onConexion: (conectado: boolean) => void) {
    const channel = supabase
      .channel(`contraofertas:${viajeId}:${++secuenciaCanalesOfertas}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "contraofertas_viaje",
          filter: `viaje_id=eq.${viajeId}`,
        },
        () => {
          onUpdate();
        }
      )
      .subscribe((estado) => onConexion(estado === "SUBSCRIBED"));

    return () => {
      void supabase.removeChannel(channel);
    };
  },
};
