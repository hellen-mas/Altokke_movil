import { supabase } from "@/shared/api/supabase";
import { notificarEventoPush } from "./pushNotificacionHelper";
import { enviarUnaVez } from "../utils/operacionesViajePasajero";
import { interpretarEnvioChat, leerMensajeChat, leerViajeChat, textoChat } from "../utils/chatViaje";
import type { AsignacionChat, ContextoChat, ResultadoEnvioChat } from "../utils/chatViaje";

let secuenciaCanalesChat = 0;

export interface MensajeInApp {
  id: string;
  viaje_id: string;
  remitente_id: string;
  contenido: string;
  tipo: "texto" | "audio" | "quick_reply";
  audio_url: string | null;
  duracion_segundos: number | null;
  leido: boolean | null;
  creado_en: string;
}

export interface QuickReplyPreset {
  id: string;
  texto: string;
  destinatario: "conductor" | "pasajero";
}

export const QUICK_REPLIES_PASAJERO: QuickReplyPreset[] = [
  { id: "p_1", texto: "Ya salgo a la puerta", destinatario: "pasajero" },
  { id: "p_2", texto: "Estoy saliendo con equipaje/bolsas", destinatario: "pasajero" },
  { id: "p_3", texto: "Espéreme 1 minuto, por favor", destinatario: "pasajero" },
  { id: "p_4", texto: "Estoy esperando en la vereda", destinatario: "pasajero" },
];

export const QUICK_REPLIES_CONDUCTOR: QuickReplyPreset[] = [
  { id: "c_1", texto: "Ya estoy en la puerta de recogida", destinatario: "conductor" },
  { id: "c_2", texto: "Estoy a 2 cuadras, en camino", destinatario: "conductor" },
  { id: "c_3", texto: "Hay congestión/bache, llego en 2 min", destinatario: "conductor" },
  { id: "c_4", texto: "¿Cuál es el color de su fachada o casa?", destinatario: "conductor" },
];

export const comunicacionViajeService = {
  async enviarMensaje(
    contexto: ContextoChat,
    contenido: string,
    tipo: "texto" | "quick_reply",
  ): Promise<ResultadoEnvioChat> {
    const limpio = textoChat(contenido);
    if (!limpio) return { tipo: "rechazado" };
    const datos = {
      viaje_id: contexto.viajeId,
      remitente_id: contexto.usuarioId,
      contenido: limpio,
      tipo,
    };
    const respuesta = await enviarUnaVez((signal) => supabase.from("mensajes_viaje")
      .insert(datos).select().abortSignal(signal).single().retry(false));
    return interpretarEnvioChat(respuesta, datos);
  },

  notificarMensaje(mensaje: MensajeInApp, interlocutorId: string) {
    notificarEventoPush({
      evento: "chat_mensaje",
      viajeId: mensaje.viaje_id,
      usuarioDestinoId: interlocutorId,
      titulo: "Nuevo mensaje de viaje",
      mensaje: mensaje.contenido,
    });
  },

  /**
   * Sube una nota de voz al bucket privado 'audios-comunicacion' y registra el mensaje.
   */
  async enviarNotaVoz(
    viajeId: string,
    remitenteId: string,
    audioBytes: ArrayBuffer | Uint8Array,
    nombreArchivo: string,
    duracionSegundos: number
  ): Promise<MensajeInApp | null> {
    try {
      const ruta = `${viajeId}/${Date.now()}_${nombreArchivo}`;
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from("audios-comunicacion")
        .upload(ruta, audioBytes, {
          contentType: "audio/m4a",
          upsert: false,
        });

      if (uploadError || !uploadData) {
        console.warn("Aviso al subir audio:", uploadError?.message);
        return null;
      }

      const { data: signedData, error: signedError } = await supabase.storage
        .from("audios-comunicacion")
        .createSignedUrl(uploadData.path, 3600);

      if (signedError || !signedData?.signedUrl) {
        return null;
      }

      const { data, error } = await supabase
        .from("mensajes_viaje")
        .insert({
          viaje_id: viajeId,
          remitente_id: remitenteId,
          contenido: "[Nota de voz]",
          tipo: "audio",
          audio_url: signedData.signedUrl,
          duracion_segundos: Math.min(Math.max(1, Math.round(duracionSegundos)), 30),
        })
        .select()
        .single();

      if (error) {
        console.warn("Aviso al registrar nota de voz:", error.message);
        return null;
      }

      return leerMensajeChat(data);
    } catch (err) {
      console.warn("Excepción al enviar nota de voz:", err);
      return null;
    }
  },

  async verificarViaje(viajeId: string, signal: AbortSignal) {
    const { data, error } = await supabase.from("viajes")
      .select("id,estado,pasajero_id,conductor_id,aceptado_en")
      .eq("id", viajeId).abortSignal(signal).maybeSingle();
    if (error) throw error;
    if (data === null) return null;
    const viaje = leerViajeChat(data);
    if (!viaje || viaje.id !== viajeId) throw new Error("Respuesta de viaje inválida.");
    return viaje;
  },

  async obtenerMensajesViaje(contexto: ContextoChat, asignacion: AsignacionChat, signal: AbortSignal) {
    const consulta = supabase.from("mensajes_viaje")
      .select("*").eq("viaje_id", contexto.viajeId)
      .in("remitente_id", [contexto.usuarioId, asignacion.interlocutorId]);
    consulta.gte("creado_en", asignacion.aceptadoEn);
    const { data, error } = await consulta.order("creado_en", { ascending: true }).abortSignal(signal);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Historial de chat inválido.");
    return data.map((fila) => {
      const mensaje = leerMensajeChat(fila);
      if (!mensaje || mensaje.viaje_id !== contexto.viajeId) throw new Error("Mensaje de chat inválido.");
      return mensaje;
    });
  },

  async marcarComoLeidos(viajeId: string, remitenteId: string, ids: string[], signal: AbortSignal) {
    const { data, error } = await supabase.from("mensajes_viaje")
      .update({ leido: true }).eq("viaje_id", viajeId).eq("remitente_id", remitenteId)
      .in("id", ids).select("id,leido").abortSignal(signal);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Confirmación de lectura inválida.");
    return data.flatMap((fila) => fila && fila.leido === true && ids.includes(fila.id) ? [fila.id] : []);
  },

  suscribirMensajes(
    contexto: ContextoChat,
    recibir: (mensaje: MensajeInApp, nuevo: boolean) => void,
    cambioViaje: (viaje: unknown) => void,
    conexion: (conectado: boolean) => void,
    datoInvalido: () => void,
  ) {
    let activo = true;
    const filtro = { schema: "public", table: "mensajes_viaje", filter: `viaje_id=eq.${contexto.viajeId}` };
    const leer = (fila: unknown, nuevo: boolean) => {
      if (!activo) return;
      const mensaje = leerMensajeChat(fila);
      if (!mensaje || mensaje.viaje_id !== contexto.viajeId) datoInvalido();
      else recibir(mensaje, nuevo);
    };
    const canal = supabase
      .channel(`chat_viaje:${contexto.viajeId}:${contexto.usuarioId}:${++secuenciaCanalesChat}`)
      .on("postgres_changes", { ...filtro, event: "INSERT" }, ({ new: fila }) => leer(fila, true))
      .on("postgres_changes", { ...filtro, event: "UPDATE" }, ({ new: fila }) => leer(fila, false));
    // El pasajero ya recibe los cambios del viaje por su seguimiento activo.
    if (contexto.rol === "conductor") {
      canal.on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "viajes", filter: `id=eq.${contexto.viajeId}`,
      }, ({ new: fila }) => {
        if (!activo) return;
        const viaje = leerViajeChat(fila);
        if (viaje?.id === contexto.viajeId) cambioViaje(viaje);
        else datoInvalido();
      });
    }
    canal.subscribe((estado) => { if (activo) conexion(estado === "SUBSCRIBED"); });

    return () => {
      if (!activo) return;
      activo = false;
      void supabase.removeChannel(canal);
    };
  },
};
