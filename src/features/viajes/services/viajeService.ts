import type { Tables } from "@/shared/types/database.types";
import { supabase } from "@/shared/api/supabase";
import type { ViajeHistorial } from "@/features/viajes/constants/pasajero";
import { CAMPOS_VIAJE_PASAJERO, ESTADOS_VIAJE_EN_CURSO, crearLugarViaje, horasRegistradasViaje, type ViajePasajero } from "../utils/viajePasajero";
import { obtenerResumenPago } from "../utils/pagoViajePasajero";
import { leerCalificacion, type BorradorCalificacion, type CalificacionGuardada, type ContextoCalificacion, type ResultadoCalificacion } from "../utils/calificacionViaje";
import { enviarUnaVez, interpretarCancelacion, interpretarFalloRpc, interpretarSolicitud } from "../utils/operacionesViajePasajero";

export interface DestinoFrecuente {
  id: string; usuarioId: string; nombre: string; direccion: string;
  latitud: number; longitud: number; creadoEn: string;
}

export interface AgregarDestinoFrecuenteInput {
  usuarioId: string; nombre: string; direccion: string;
  latitud: number; longitud: number;
}

export interface DatosOperativosViajeConductor {
  viajeId: string; pasajeroPrimerNombre: string; pasajeroAvatar: string | null;
  pasajeroCalificacion: number; origenTexto: string; origenLat: number; origenLng: number;
  destinoTexto: string; destinoLat: number; destinoLng: number; tarifa: number;
  metodoPago: string; estado: string;
}

export interface CotizarViajeInput {
  origenLat: number; origenLng: number; destinoLat: number; destinoLng: number;
  tipoServicio: "normal" | "express";
}

export interface CrearViajeInput extends CotizarViajeInput {
  pasajeroId: string; origenTexto: string; destinoTexto: string;
  metodoPago: string; pagaCon?: number;
}

// Las migraciones incluyen iniciado_en y fin_viaje aunque el tipo generado aún no.
type FilaHistorial = Pick<Tables<"viajes">,
  "id" | "origen_texto" | "destino_texto" | "destino_lat" | "destino_lng" | "tarifa_estimada" |
  "tarifa_final" | "metodo_pago" | "paga_con" | "vuelto_estimado" | "pago_estado" | "estado" | "creado_en" | "finalizado_en"
> & Pick<ViajePasajero, "iniciado_en" | "fin_viaje">;

export const viajeService = {
  async cotizarViaje(input: CotizarViajeInput) {
    const { data, error } = await supabase.rpc("cotizar_viaje", {
      p_origen_lat: input.origenLat,
      p_origen_lng: input.origenLng,
      p_destino_lat: input.destinoLat,
      p_destino_lng: input.destinoLng,
      p_tipo_servicio: input.tipoServicio,
    });
    if (error) throw error;
    return data;
  },

  async crearViaje(input: CrearViajeInput) {
    const respuesta = await enviarUnaVez((signal) => supabase.rpc("solicitar_viaje_con_servicio", {
      p_origen_texto: input.origenTexto,
      p_destino_texto: input.destinoTexto,
      p_origen_lat: input.origenLat,
      p_origen_lng: input.origenLng,
      p_destino_lat: input.destinoLat,
      p_destino_lng: input.destinoLng,
      p_metodo_pago: input.metodoPago,
      p_tipo_servicio: input.tipoServicio,
      p_paga_con: input.metodoPago === "efectivo" ? input.pagaCon ?? null : null,
    }).retry(false).abortSignal(signal));
    return interpretarSolicitud(respuesta);
  },

  async obtenerViajeActivoPasajero(pasajeroId: string, signal: AbortSignal) {
    const { data, error } = await supabase
      .from("viajes")
      .select(CAMPOS_VIAJE_PASAJERO)
      .eq("pasajero_id", pasajeroId)
      .in("estado", ESTADOS_VIAJE_EN_CURSO)
      .order("creado_en", { ascending: false })
      .limit(1)
      .abortSignal(signal)
      .maybeSingle()
      .overrideTypes<ViajePasajero | null, { merge: false }>();

    if (error) throw error;
    return data;
  },

  async obtenerViajePasajero(pasajeroId: string, viajeId: string, signal: AbortSignal) {
    const { data, error } = await supabase
      .from("viajes")
      .select(CAMPOS_VIAJE_PASAJERO)
      .eq("pasajero_id", pasajeroId)
      .eq("id", viajeId)
      .abortSignal(signal)
      .maybeSingle()
      .overrideTypes<ViajePasajero | null, { merge: false }>();
    if (error) throw error;
    return data;
  },

  async finalizarViaje(viajeId: string, _tarifaFinal?: number) {
    if (!viajeId) throw new Error("Se requiere el identificador del viaje.");
    try {
      const { error } = await supabase.rpc("finalizar_viaje", { p_viaje_id: viajeId });
      if (error) throw new Error(error.message);
      const { data, error: errorLectura } = await supabase.from("viajes").select().eq("id", viajeId).single();
      if (errorLectura) throw new Error(errorLectura.message);
      return data;
    } catch (err: unknown) {
      console.warn("No se pudo finalizar el viaje:", err);
      throw err;
    }
  },

  /** Cancela el viaje mediante una transición validada en PostgreSQL con soporte para motivo. */
  async cancelarViaje(viajeId: string, motivo: string) {
    const respuesta = await enviarUnaVez((signal) => supabase.rpc("cancelar_viaje_pasajero", {
      p_viaje_id: viajeId,
      p_motivo: motivo.trim(),
    }).retry(false).abortSignal(signal));
    return interpretarCancelacion(respuesta);
  },

  async obtenerCalificacion(contexto: ContextoCalificacion): Promise<CalificacionGuardada | null> {
    const respuesta = await enviarUnaVez((signal) => supabase.from("calificaciones")
      .select("id,viaje_id,autor_id,receptor_id,puntuacion")
      .eq("viaje_id", contexto.viajeId)
      .eq("autor_id", contexto.autorId)
      .abortSignal(signal)
      .maybeSingle());

    if (!respuesta || respuesta.error || respuesta.status < 200 || respuesta.status >= 300) {
      throw new Error("No se pudo verificar la calificación.");
    }
    if (respuesta.data === null) return null;
    const calificacion = leerCalificacion(respuesta.data, contexto);
    if (!calificacion) throw new Error("La calificación no corresponde al viaje actual.");
    return calificacion;
  },

  async registrarCalificacion(
    contexto: ContextoCalificacion, borrador: BorradorCalificacion,
  ): Promise<ResultadoCalificacion> {
    const { puntuacion, comentario, etiquetas } = borrador;
    const payload = {
      viaje_id: contexto.viajeId,
      autor_id: contexto.autorId,
      receptor_id: contexto.receptorId,
      puntuacion,
      comentario: comentario.trim() || null,
      ...(etiquetas.length ? { etiquetas } : {}),
    };

    const respuesta = await enviarUnaVez((signal) => supabase.from("calificaciones")
      .insert(payload)
      .select("id,viaje_id,autor_id,receptor_id,puntuacion,comentario,etiquetas")
      .abortSignal(signal)
      .maybeSingle()
      .retry(false));

    if (!respuesta) return { tipo: "incierta" };
    if (respuesta.error) {
      const fallo = interpretarFalloRpc(respuesta);
      return { tipo: fallo.tipo === "rechazada" && respuesta.error.code !== "PGRST116" ? "rechazada"
        : fallo.tipo === "conflicto" ? "conflicto" : "incierta" };
    }

    const calificacion = leerCalificacion(respuesta.data, contexto);
    if (respuesta.status < 200 || respuesta.status >= 300 || !calificacion || calificacion.puntuacion !== puntuacion ||
        respuesta.data?.comentario !== payload.comentario ||
        JSON.stringify(respuesta.data?.etiquetas ?? []) !== JSON.stringify(etiquetas)) return { tipo: "incierta" };
    return { tipo: "registrada", calificacion };
  },

  async confirmarPagoViaje(viajeId: string) {
    if (!viajeId) throw new Error("Se requiere el identificador del viaje.");
    const { data, error } = await supabase.rpc("confirmar_pago_viaje", {
      p_viaje_id: viajeId,
    });
    if (error) throw new Error(`No se pudo confirmar el pago: ${error.message}`);
    return data;
  },

  async obtenerDatosViajeParaReporte(viajeId: string, pasajeroId: string, signal: AbortSignal) {
    if (!viajeId) return null;
    const { data, error } = await supabase
      .from("viajes")
      .select("id, creado_en, origen_texto, destino_texto, tarifa_final, tarifa_estimada, estado")
      .eq("id", viajeId).eq("pasajero_id", pasajeroId).abortSignal(signal)
      .maybeSingle();
    if (error) throw new Error(`No se pudo recuperar el viaje: ${error.message}`);
    if (!data) return null;
    return {
      id: data.id,
      fecha: new Date(data.creado_en),
      origen: data.origen_texto,
      destino: data.destino_texto,
      tarifa: data.tarifa_final ?? data.tarifa_estimada,
      estado: data.estado,
    };
  },

  async obtenerViajesParaNotificaciones(pasajeroId: string) {
    if (!pasajeroId) throw new Error("Se requiere el ID del pasajero.");
    const { data, error } = await supabase
      .from("viajes")
      .select("id, estado, creado_en")
      .eq("pasajero_id", pasajeroId)
      .order("creado_en", { ascending: false })
      .limit(8);

    if (error) throw new Error(`No se pudieron consultar las notificaciones: ${error.message}`);
    return data ?? [];
  },

  /**
   * Obtiene únicamente los viajes finalizados o cancelados
   * del pasajero desde Supabase.
   */
  async obtenerHistorialPasajero(
    userId: string,
    limite = 50
  ): Promise<ViajeHistorial[]> {
    if (!userId) {
      throw new Error(
        "Se requiere una sesión de pasajero para consultar el historial."
      );
    }

    const estadosHistorial = [
      "finalizado",
      "cancelado_pasajero",
      "cancelado_conductor",
    ] as const;

    const { data, error } = await supabase
      .from("viajes")
      .select(
        "id, origen_texto, destino_texto, destino_lat, destino_lng, tarifa_estimada, tarifa_final, metodo_pago, paga_con, vuelto_estimado, pago_estado, estado, creado_en, iniciado_en, finalizado_en, fin_viaje"
      )
      .eq("pasajero_id", userId)
      .in("estado", estadosHistorial)
      .order("creado_en", { ascending: false })
      .limit(limite)
      .overrideTypes<FilaHistorial[], { merge: false }>();

    if (error) {
      console.error(
        "Error al consultar el historial de viajes:",
        error
      );

      throw new Error(
        `No se pudo cargar el historial: ${error.message}`
      );
    }

    return (data ?? []).map((viaje) => ({
      id: viaje.id,
      fecha: new Date(viaje.creado_en),
      origen: viaje.origen_texto,
      destino: viaje.destino_texto,
      lugarDestino: crearLugarViaje(
        `destino-viaje-${viaje.id}`, viaje.destino_texto, viaje.destino_lat, viaje.destino_lng,
      ),
      tarifa: Number(
        viaje.tarifa_final ?? viaje.tarifa_estimada ?? 0
      ),
      pago: viaje.estado === "finalizado" ? obtenerResumenPago(viaje) : undefined,
      ...horasRegistradasViaje(viaje),
      estado:
        viaje.estado === "finalizado"
          ? "completado"
          : "cancelado",
    }));
  },

  /**
   * Consulta los destinos frecuentes registrados por el pasajero (P-03).
   */
  async obtenerDestinosFrecuentes(usuarioId: string): Promise<DestinoFrecuente[]> {
    if (!usuarioId) return [];

    const { data, error } = await supabase
      .from("destinos_frecuentes")
      .select("id, usuario_id, nombre, direccion, latitud, longitud, creado_en")
      .eq("usuario_id", usuarioId)
      .order("creado_en", { ascending: false });

    if (error) {
      console.warn("Aviso al consultar destinos frecuentes:", error.message);
      return [];
    }

    return (data ?? []).map((d) => ({
      id: d.id,
      usuarioId: d.usuario_id,
      nombre: d.nombre,
      direccion: d.direccion,
      latitud: Number(d.latitud),
      longitud: Number(d.longitud),
      creadoEn: d.creado_en,
    }));
  },

  /**
   * Registra un nuevo destino frecuente para el pasajero (P-03).
   */
  async agregarDestinoFrecuente(
    input: AgregarDestinoFrecuenteInput
  ): Promise<DestinoFrecuente> {
    if (!input.usuarioId || !input.nombre.trim() || !input.direccion.trim()) {
      throw new Error("Datos incompletos para registrar el destino frecuente.");
    }

    const { data, error } = await supabase
      .from("destinos_frecuentes")
      .insert({
        usuario_id: input.usuarioId,
        nombre: input.nombre.trim(),
        direccion: input.direccion.trim(),
        latitud: input.latitud,
        longitud: input.longitud,
      })
      .select()
      .single();

    if (error || !data) {
      throw new Error(`No se pudo guardar el destino: ${error?.message || "Error desconocido"}`);
    }

    return {
      id: data.id,
      usuarioId: data.usuario_id,
      nombre: data.nombre,
      direccion: data.direccion,
      latitud: Number(data.latitud),
      longitud: Number(data.longitud),
      creadoEn: data.creado_en,
    };
  },

  /**
   * Elimina un destino frecuente del pasajero (P-03).
   */
  async eliminarDestinoFrecuente(id: string, usuarioId: string): Promise<boolean> {
    if (!id || !usuarioId) return false;

    const { error } = await supabase
      .from("destinos_frecuentes")
      .delete()
      .eq("id", id)
      .eq("usuario_id", usuarioId);

    if (error) {
      console.warn("Aviso al eliminar destino frecuente:", error.message);
      return false;
    }

    return true;
  },

  /**
   * Consulta los datos mínimos del viaje autorizados para el conductor (P-08 / LPDP Ley 29733).
   */
  async obtenerDatosViajeParaConductor(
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
  },
};
