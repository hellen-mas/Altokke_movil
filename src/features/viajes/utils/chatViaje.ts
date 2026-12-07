import type { MensajeInApp } from "../services/comunicacionViajeService";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}(?::\d{2})?)$/i;
const ESTADOS_CHAT = ["aceptado", "en_camino_origen", "esperando_pasajero", "en_viaje"];

export function idChat(valor: unknown): valor is string {
  return typeof valor === "string" && UUID.test(valor);
}

export function instanteChat(fecha: string) {
  return Date.parse(fecha.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
}

function fechaChat(valor: unknown): valor is string {
  return typeof valor === "string" && TIMESTAMP.test(valor) && Number.isFinite(instanteChat(valor));
}

export function textoChat(contenido: string) {
  const texto = contenido.trim();
  return texto.length > 0 && texto.length <= 500 ? texto : null;
}

export type ContextoChat = {
  viajeId: string;
  usuarioId: string;
  rol: "conductor" | "pasajero";
  interlocutorId?: string;
  aceptadoEn?: string | null;
};

export type AsignacionChat = {
  interlocutorId: string;
  aceptadoEn: string;
};

export function leerViajeChat(fila: unknown) {
  if (!fila || typeof fila !== "object" || Array.isArray(fila)) return null;
  const { id, pasajero_id, conductor_id, estado, aceptado_en } = fila as Record<string, unknown>;
  if (!idChat(id) || !idChat(pasajero_id) || (conductor_id !== null && !idChat(conductor_id)) ||
      (estado !== null && (typeof estado !== "string" || !estado)) ||
      (aceptado_en !== null && !fechaChat(aceptado_en))) return null;
  return { id, pasajero_id, conductor_id, estado, aceptado_en };
}

export function asignacionChat(fila: unknown, contexto: ContextoChat): AsignacionChat | null {
  const viaje = leerViajeChat(fila);
  if (!viaje || viaje.id !== contexto.viajeId || !viaje.estado || !ESTADOS_CHAT.includes(viaje.estado) ||
      !viaje.conductor_id || !viaje.aceptado_en) return null;

  const pasajero = contexto.rol === "pasajero";
  const titular = pasajero ? viaje.pasajero_id : viaje.conductor_id;
  const interlocutorId = pasajero ? viaje.conductor_id : viaje.pasajero_id;
  if (titular !== contexto.usuarioId || titular === interlocutorId ||
      (contexto.interlocutorId && contexto.interlocutorId !== interlocutorId) ||
      (contexto.aceptadoEn != null && !mismaFechaChat(contexto.aceptadoEn, viaje.aceptado_en))) return null;
  return { interlocutorId, aceptadoEn: viaje.aceptado_en };
}

export function mismaFechaChat(a: string, b: string) {
  return instanteChat(a) === instanteChat(b);
}

export function leerMensajeChat(fila: unknown): MensajeInApp | null {
  if (!fila || typeof fila !== "object" || Array.isArray(fila)) return null;
  const { id, viaje_id, remitente_id, contenido, tipo, audio_url, duracion_segundos, leido, creado_en } =
    fila as Record<string, unknown>;
  if (!idChat(id) || !idChat(viaje_id) || !idChat(remitente_id) ||
      typeof contenido !== "string" || !contenido.trim() || !fechaChat(creado_en) ||
      (tipo !== "texto" && tipo !== "audio" && tipo !== "quick_reply") ||
      (audio_url !== null && typeof audio_url !== "string") ||
      (duracion_segundos !== null && (typeof duracion_segundos !== "number" ||
        !Number.isInteger(duracion_segundos) || duracion_segundos < 1)) ||
      (leido !== null && typeof leido !== "boolean")) return null;
  return { id, viaje_id, remitente_id, contenido, tipo, audio_url, duracion_segundos, leido, creado_en };
}

export function mensajeDeConversacion(mensaje: MensajeInApp, contexto: ContextoChat, asignacion: AsignacionChat) {
  return mensaje.viaje_id === contexto.viajeId &&
    (mensaje.remitente_id === contexto.usuarioId || mensaje.remitente_id === asignacion.interlocutorId) &&
    instanteChat(mensaje.creado_en) >= instanteChat(asignacion.aceptadoEn);
}

export type ResultadoEnvioChat =
  | { tipo: "enviado"; mensaje: MensajeInApp }
  | { tipo: "rechazado" | "incierto" };

export function interpretarEnvioChat(
  respuesta: { data: unknown; status: number; error: { code?: string } | null } | null,
  esperado: Pick<MensajeInApp, "viaje_id" | "remitente_id" | "contenido" | "tipo">,
): ResultadoEnvioChat {
  if (!respuesta) return { tipo: "incierto" };
  if (respuesta.error) {
    const { status } = respuesta;
    return { tipo: status >= 400 && status < 500 && status !== 408 && respuesta.error.code !== "PGRST116"
      ? "rechazado" : "incierto" };
  }
  const mensaje = leerMensajeChat(respuesta.data);
  return respuesta.status >= 200 && respuesta.status < 300 && mensaje &&
    mensaje.viaje_id === esperado.viaje_id && mensaje.remitente_id === esperado.remitente_id &&
    mensaje.contenido === esperado.contenido && mensaje.tipo === esperado.tipo
    ? { tipo: "enviado", mensaje } : { tipo: "incierto" };
}
