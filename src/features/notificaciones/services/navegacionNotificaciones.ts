import type { RolUsuario } from "@/features/autenticacion/store/authStore";

const EVENTOS_PASAJERO = new Set([
  "viaje_aceptado", "conductor_en_camino", "conductor_llego",
  "conductor_llegada", "viaje_iniciado", "viaje_finalizado",
  "viaje_cancelado_conductor", "viaje_reabierto", "contraoferta",
]);
const EVENTOS_CONDUCTOR = new Set(["nueva_solicitud", "solicitud_viaje", "viaje_cancelado_pasajero"]);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function obtenerIdViajeNotificacion(datos: unknown): string | null {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const { viaje_id, viajeId } = datos as Record<string, unknown>;
  if (viaje_id != null && viajeId != null && viaje_id !== viajeId) return null;
  const id = viaje_id ?? viajeId;
  return typeof id === "string" && UUID.test(id) ? id : null;
}

export function obtenerRutaNotificacion(datos: unknown, rol: RolUsuario, viajeActivoId?: string | null) {
  if (!datos || typeof datos !== "object" || Array.isArray(datos) || !rol) return null;
  const { tipo, categoria, destino } = datos as Record<string, unknown>;
  const id = obtenerIdViajeNotificacion(datos);
  const alternativa = rol === "conductor" ? "/conductor/solicitudes" : "/notificaciones";

  if (tipo === "solicitud_aprobada" || categoria === "aprobaciones") {
    return rol === "conductor" ? "/(auth)/estado-solicitud" : null;
  }
  if (tipo === "recarga_aprobada" || tipo === "recarga_fallida") {
    return rol === "conductor" ? "/conductor/billetera" : null;
  }
  if (typeof tipo === "string" && EVENTOS_CONDUCTOR.has(tipo)) {
    return rol === "conductor" ? alternativa : null;
  }
  if (typeof tipo === "string" && EVENTOS_PASAJERO.has(tipo) && rol !== "pasajero") return null;
  if (tipo === "calificacion_recibida" && rol !== "conductor") return null;
  if (categoria === "cuenta") return rol === "conductor" ? "/conductor/cuenta" : "/cuenta";
  if (tipo === "pago_recibido") return rol === "pasajero" ? "/notificaciones" : null;
  if (categoria === "pagos") return rol === "conductor" ? "/conductor/ganancias" : "/notificaciones";

  if (categoria === "viajes" || tipo === "chat_mensaje" ||
      (typeof tipo === "string" && EVENTOS_PASAJERO.has(tipo))) {
    if (!id || id !== viajeActivoId) return alternativa;
    if (rol === "conductor") return destino === "viaje-activo" ? "/conductor/viaje-activo" : alternativa;
    if (destino === "buscando-conductor") return "/buscando-conductor";
    if (destino === "viaje-activo") return "/viaje-activo";
    return alternativa;
  }
  return categoria == null ? alternativa : null;
}
