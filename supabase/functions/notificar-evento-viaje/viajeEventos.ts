/// <reference path="../deno.d.ts" />
import type { SupabaseClient } from "@supabase/supabase-js";

export type AdminClient = SupabaseClient<any, "public", any>;

export interface Viaje {
  id: string;
  pasajero_id: string;
  conductor_id: string | null;
  estado: string;
  pago_estado?: "pendiente" | "recibido" | null;
  origen_texto: string;
  destino_texto: string;
}

export interface EventoWebhook {
  type: "INSERT" | "UPDATE";
  table: string;
  schema: string;
  record: Viaje;
  old_record?: Viaje | null;
  calificacion_id?: string;
}

export interface GrupoPush {
  usuarios: string[];
  tipo: string;
  destino: string;
  titulo: string;
  mensaje: string;
}

function serializarCanonico(valor: unknown): string {
  if (valor === null || typeof valor !== "object") {
    return JSON.stringify(valor) ?? "null";
  }
  if (Array.isArray(valor)) {
    return `[${valor.map(serializarCanonico).join(",")}]`;
  }
  const objeto = valor as Record<string, unknown>;
  return `{${Object.keys(objeto)
    .sort()
    .map((clave) => `${JSON.stringify(clave)}:${serializarCanonico(objeto[clave])}`)
    .join(",")}}`;
}

export async function generarHashEvento(evento: EventoWebhook): Promise<string> {
  const contenido = evento.table === "calificaciones"
    ? `calificacion:${evento.calificacion_id}`
    : serializarCanonico(evento);

  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(contenido),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function obtenerConductoresDisponibles(
  admin: AdminClient,
  excluir: string[] = [],
): Promise<string[]> {
  const { data, error } = await admin
    .from("conductores_perfil")
    .select("usuario_id")
    .eq("estado", "aprobado")
    .eq("en_linea", true);

  if (error) {
    throw new Error(`Error consultando conductores: ${error.message}`);
  }

  return (data ?? [])
    .map((c: { usuario_id: string }) => c.usuario_id)
    .filter((id: string) => !excluir.includes(id));
}

export async function obtenerGruposEvento(
  admin: AdminClient,
  evento: EventoWebhook,
): Promise<GrupoPush[]> {
  const viaje = evento.record;
  const anterior = evento.old_record;
  const grupos: GrupoPush[] = [];

  if (evento.table === "calificaciones") {
    return viaje.conductor_id
      ? [{
          usuarios: [viaje.conductor_id],
          tipo: "calificacion_recibida",
          destino: "cuenta",
          titulo: "Nueva calificación recibida",
          mensaje: "Un pasajero calificó tu servicio en Altokke.",
        }]
      : [];
  }

  if (evento.type === "INSERT" && viaje.estado === "buscando") {
    const conductores = await obtenerConductoresDisponibles(admin);
    if (conductores.length > 0) {
      grupos.push({
        usuarios: conductores,
        tipo: "nueva_solicitud",
        destino: "solicitudes",
        titulo: "Nueva solicitud de viaje",
        mensaje: "Hay un pasajero esperando. Abre ALTOKKE para revisar la solicitud.",
      });
    }
    return grupos;
  }

  if (evento.type !== "UPDATE" || !anterior) {
    return grupos;
  }

  if (viaje.pago_estado === "recibido" && anterior.pago_estado !== "recibido") {
    return [{
      usuarios: [viaje.pasajero_id],
      tipo: "pago_recibido",
      destino: "notificaciones",
      titulo: "Pago confirmado",
      mensaje: "El conductor confirmó la recepción del pago de tu viaje.",
    }];
  }

  if (
    viaje.estado === "aceptado" &&
    (anterior.estado !== "aceptado" || anterior.conductor_id !== viaje.conductor_id)
  ) {
    grupos.push({
      usuarios: [viaje.pasajero_id],
      tipo: "viaje_aceptado",
      destino: "viaje-activo",
      titulo: "¡Tu viaje fue aceptado!",
      mensaje: "Un conductor aceptó tu solicitud. Ya puedes ver los detalles.",
    });
  } else if (viaje.estado === "en_camino_origen" && anterior.estado !== viaje.estado) {
    grupos.push({
      usuarios: [viaje.pasajero_id],
      tipo: "conductor_en_camino",
      destino: "viaje-activo",
      titulo: "Tu conductor está en camino",
      mensaje: "Tu conductor se dirige al punto de recojo.",
    });
  } else if (viaje.estado === "esperando_pasajero" && anterior.estado !== viaje.estado) {
    grupos.push({
      usuarios: [viaje.pasajero_id],
      tipo: "conductor_llego",
      destino: "viaje-activo",
      titulo: "¡Tu conductor llegó!",
      mensaje: "Tu mototaxi está esperando en el punto de recojo.",
    });
  } else if (viaje.estado === "en_viaje" && anterior.estado !== viaje.estado) {
    grupos.push({
      usuarios: [viaje.pasajero_id],
      tipo: "viaje_iniciado",
      destino: "viaje-activo",
      titulo: "Tu viaje ha comenzado",
      mensaje: "Disfruta tu recorrido con ALTOKKE.",
    });
  } else if (viaje.estado === "finalizado" && anterior.estado !== viaje.estado) {
    grupos.push({
      usuarios: [viaje.pasajero_id],
      tipo: "viaje_finalizado",
      destino: "viaje-activo",
      titulo: "Viaje finalizado",
      mensaje: "Tu recorrido ha terminado. ¡Gracias por viajar con ALTOKKE!",
    });
  } else if (viaje.estado === "cancelado_pasajero" && anterior.estado !== viaje.estado) {
    const conductorId = anterior.conductor_id ?? viaje.conductor_id;
    if (conductorId) {
      grupos.push({
        usuarios: [conductorId],
        tipo: "viaje_cancelado_pasajero",
        destino: "solicitudes",
        titulo: "Viaje cancelado",
        mensaje: "El pasajero canceló la solicitud.",
      });
    }
  } else if (viaje.estado === "cancelado_conductor" && anterior.estado !== viaje.estado) {
    grupos.push({
      usuarios: [viaje.pasajero_id],
      tipo: "viaje_cancelado_conductor",
      destino: "buscando-conductor",
      titulo: "El conductor canceló el viaje",
      mensaje: "Puedes continuar buscando otro conductor.",
    });
  } else if (
    viaje.estado === "buscando" &&
    anterior.estado !== "buscando" &&
    anterior.conductor_id &&
    !viaje.conductor_id
  ) {
    grupos.push({
      usuarios: [viaje.pasajero_id],
      tipo: "viaje_reabierto",
      destino: "buscando-conductor",
      titulo: "Buscando otro conductor",
      mensaje: "La asignación anterior fue cancelada. Estamos buscando otro conductor.",
    });

    const conductores = await obtenerConductoresDisponibles(admin, [anterior.conductor_id]);
    if (conductores.length > 0) {
      grupos.push({
        usuarios: conductores,
        tipo: "nueva_solicitud",
        destino: "solicitudes",
        titulo: "Nueva solicitud disponible",
        mensaje: "Hay un viaje disponible. Abre ALTOKKE para revisarlo.",
      });
    }
  }

  return grupos;
}
