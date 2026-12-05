/// <reference path="../deno.d.ts" />
import { createClient } from "@supabase/supabase-js";
import { enviarPushExpo, type ExpoPushMessage } from "../_shared/expoPush.ts";
import { compararEnTiempoConstante, partirEnLotes } from "../_shared/seguridad.ts";
import {
  generarHashEvento,
  obtenerGruposEvento,
  type EventoWebhook,
} from "./viajeEventos.ts";

interface TokenPush {
  id: string;
  usuario_id: string;
  token: string;
}

const responder = (data: unknown, status = 200) =>
  Response.json(data, { status });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return responder({ error: "Método no permitido" }, 405);
  }

  let finalizarEvento:
    | ((estado: "completado" | "fallido", detalle?: string) => Promise<void>)
    | null = null;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const webhookSecret = Deno.env.get("APPROVAL_WEBHOOK_SECRET");

    if (!supabaseUrl || !serviceRoleKey || !webhookSecret) {
      throw new Error("Faltan credenciales de configuración.");
    }

    const authorizationRecibida = req.headers.get("Authorization") ?? "";
    const secretoRecibido = req.headers.get("x-webhook-secret") ?? "";

    const [coincideWebhook, coincideServiceRole] = await Promise.all([
      compararEnTiempoConstante(secretoRecibido, webhookSecret),
      compararEnTiempoConstante(authorizationRecibida, `Bearer ${serviceRoleKey}`),
    ]);

    if (!coincideWebhook && !coincideServiceRole) {
      return responder({ error: "No autorizado" }, 401);
    }

    let parsed: unknown;
    try {
      parsed = await req.json();
    } catch {
      return responder({ error: "JSON inválido" }, 400);
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return responder({ error: "Evento inválido" }, 400);
    }

    const evento = parsed as EventoWebhook;

    if (
      evento.schema !== "public" ||
      (evento.table === "viajes" && evento.type !== "INSERT" && evento.type !== "UPDATE") ||
      (evento.table !== "viajes" && (
        evento.table !== "calificaciones" || evento.type !== "INSERT" || !evento.calificacion_id
      )) ||
      !evento.record?.id ||
      !evento.record?.pasajero_id
    ) {
      return responder({ error: "Evento inválido" }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const grupos = await obtenerGruposEvento(admin, evento);
    if (grupos.length === 0) {
      return responder({
        ok: true,
        ignorado: true,
        mensaje: "No hay una transición que genere notificaciones.",
      });
    }

    const eventHash = await generarHashEvento(evento);
    const { data: reclamos, error: errorReclamo } = await admin.rpc(
      "claim_push_webhook_event",
      {
        p_event_hash: eventHash,
        p_usuario_id: evento.record.pasajero_id,
        p_tipo: "evento_viaje",
      },
    );

    if (errorReclamo) {
      throw new Error(errorReclamo.message);
    }

    const reclamo = reclamos?.[0] as { event_id: string; claimed: boolean } | undefined;
    if (!reclamo?.event_id) {
      throw new Error("No se pudo reclamar el evento.");
    }
    if (!reclamo.claimed) {
      return responder({ ok: true, duplicado: true });
    }

    const eventId = reclamo.event_id;
    finalizarEvento = async (estado, detalle) => {
      const { error } = await admin
        .from("push_webhook_events")
        .update({
          estado,
          ultimo_error: detalle ?? null,
          actualizado_en: new Date().toISOString(),
        })
        .eq("id", eventId);
      if (error) throw new Error(error.message);
    };

    const usuarios = [...new Set(grupos.flatMap((grupo) => grupo.usuarios))];
    const dispositivos: TokenPush[] = [];

    for (const chunkUsuarios of partirEnLotes(usuarios, 100)) {
      const { data: tokens, error: errorTokens } = await admin
        .from("push_tokens")
        .select("id, usuario_id, token")
        .in("usuario_id", chunkUsuarios);

      if (errorTokens) {
        throw new Error(errorTokens.message);
      }
      if (tokens?.length) {
        dispositivos.push(...(tokens as TokenPush[]));
      }
    }

    if (dispositivos.length === 0) {
      await finalizarEvento("completado");
      finalizarEvento = null;
      return responder({
        ok: true,
        enviados: 0,
        mensaje: "No existen dispositivos registrados para los destinatarios.",
      });
    }

    const mensajes: ExpoPushMessage[] = [];
    const metadatosPorIndice: { usuario_id: string; push_token_id: string; categoria: string; tipo: string }[] = [];

    for (const grupo of grupos) {
      const categoria = grupo.destino === "cuenta"
        ? "cuenta"
        : grupo.tipo === "pago_recibido"
          ? "pagos"
          : "viajes";
      const channelId = categoria === "cuenta"
        ? "cuenta_v2"
        : categoria === "pagos"
          ? "pagos_v2"
          : "viajes_v3";
      const sound = categoria === "pagos"
        ? "altokke_pagos.wav"
        : categoria === "viajes"
          ? "altokke_viajes.wav"
          : "default";

      for (const dispositivo of dispositivos) {
        if (!grupo.usuarios.includes(dispositivo.usuario_id)) continue;

        mensajes.push({
          to: dispositivo.token,
          title: grupo.titulo,
          body: grupo.mensaje,
          sound,
          priority: "high",
          channelId,
          data: {
            categoria,
            tipo: grupo.tipo,
            destino: grupo.destino,
            viaje_id: evento.record.id,
          },
        });
        metadatosPorIndice.push({
          usuario_id: dispositivo.usuario_id,
          push_token_id: dispositivo.id,
          categoria,
          tipo: grupo.tipo,
        });
      }
    }

    const resultado = await enviarPushExpo(mensajes, Deno.env.get("EXPO_ACCESS_TOKEN"));
    const cerrarEnvio = finalizarEvento;
    // El envío ya llegó a Expo. Si falla la persistencia, no volver a enviar a ciegas.
    finalizarEvento = null;

    const recibos = resultado.tickets.flatMap((ticket, indice) => {
      const meta = metadatosPorIndice[indice];
      if (ticket.status !== "ok" || !ticket.ticketId || !meta) return [];
      return [{
        ticket_id: ticket.ticketId,
        usuario_id: meta.usuario_id,
        push_token_id: meta.push_token_id,
        categoria: meta.categoria,
        tipo: meta.tipo,
        estado: "pendiente",
      }];
    });

    let errorRegistroRecibos = false;
    for (const chunkRecibos of partirEnLotes(recibos, 100)) {
      const { error } = await admin
        .from("push_receipts")
        .upsert(chunkRecibos, { onConflict: "ticket_id", ignoreDuplicates: true });
      if (error) {
        errorRegistroRecibos = true;
        console.error("Error guardando recibos:", error.message);
      }
    }

    await cerrarEnvio("completado", errorRegistroRecibos
      ? "Expo respondió, pero faltan recibos por registrar."
      : resultado.fallidos > 0 ? "Uno o más envíos no fueron aceptados por Expo." : undefined);

    const invalidos = new Set(resultado.tokensInvalidos);
    const idsTokensInvalidos = dispositivos
      .filter((d) => invalidos.has(d.token))
      .map((d) => d.id);

    for (const chunkIds of partirEnLotes(idsTokensInvalidos, 100)) {
      const { error } = await admin.from("push_tokens").delete().in("id", chunkIds);
      if (error) {
        console.warn("No se pudo eliminar tokens inválidos:", error.message);
      }
    }

    return responder({
      ok: true,
      viaje_id: evento.record.id,
      dispositivos: dispositivos.length,
      aceptados_por_expo: resultado.aceptadosPorExpo,
      fallidos: resultado.fallidos,
      tickets: resultado.ticketIds.length,
      error_registro_recibos: errorRegistroRecibos,
    });
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : "Error interno";
    console.error("Error notificando evento de viaje:", error);
    if (finalizarEvento) {
      try {
        await finalizarEvento("fallido", mensaje);
      } catch (errorFinalizacion) {
        console.error("Error registrando fallo:", errorFinalizacion);
      }
    }
    return responder({ error: mensaje }, 500);
  }
});
