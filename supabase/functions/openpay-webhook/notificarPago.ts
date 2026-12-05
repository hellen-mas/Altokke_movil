/// <reference path="../deno.d.ts" />
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  enviarPushExpo,
  type ExpoPushMessage,
} from "../_shared/expoPush.ts";

export interface OpenpayWebhook {
  type?: string;
  verification_code?: string;
  transaction?: {
    id?: string;
    order_id?: string;
  };
}

export interface OpenpayTransaction {
  id?: string;
  order_id?: string;
  status?: string;
  amount?: number | string;
  currency?: string;
  method?: string;
  transaction_type?: string;
  operation_type?: string;
}

interface TokenPush {
  id: string;
  token: string;
}

export function responder(data: Record<string, unknown>, status = 200) {
  return Response.json(data, { status });
}

export async function notificarPago(
  admin: SupabaseClient,
  usuarioId: string,
  chargeId: string,
  tipo: "recarga_aprobada" | "recarga_fallida",
  monto: number,
) {
  const eventHash = `openpay:${tipo}:${chargeId}`;

  const { data: reclamos, error: errorReclamo } =
    await admin.rpc("claim_push_webhook_event", {
      p_event_hash: eventHash,
      p_usuario_id: usuarioId,
      p_tipo: tipo,
    });

  if (errorReclamo) {
    throw new Error(
      `Error registrando evento de pago: ${errorReclamo.message}`,
    );
  }

  const reclamo = reclamos?.[0] as
    | { event_id: string; claimed: boolean }
    | undefined;

  if (!reclamo?.event_id) {
    throw new Error("No se pudo registrar el evento de notificación.");
  }

  if (!reclamo.claimed) {
    return {
      duplicado: true,
      enviados: 0,
    };
  }

  const eventId = reclamo.event_id;

  try {
    const { data: tokens, error: errorTokens } = await admin
      .from("push_tokens")
      .select("id, token")
      .eq("usuario_id", usuarioId)
      .eq("plataforma", "android");

    if (errorTokens) {
      throw new Error(errorTokens.message);
    }

    const dispositivos = (tokens ?? []) as TokenPush[];

    if (dispositivos.length === 0) {
      const { error: errorCompletar } = await admin
        .from("push_webhook_events")
        .update({
          estado: "completado",
          actualizado_en: new Date().toISOString(),
        })
        .eq("id", eventId);

      if (errorCompletar) {
        console.warn("[OPENPAY] No se pudo completar evento sin tokens:", errorCompletar.message);
      }

      return {
        duplicado: false,
        enviados: 0,
      };
    }

    const aprobado = tipo === "recarga_aprobada";

    const mensajes: ExpoPushMessage[] = dispositivos.map(
      (dispositivo) => ({
        to: dispositivo.token,
        title: aprobado
          ? "¡Recarga exitosa!"
          : "Recarga no completada",
        body: aprobado
          ? `Tu recarga de S/ ${monto.toFixed(2)} se acreditó correctamente en tu billetera.`
          : `Tu recarga de S/ ${monto.toFixed(2)} no pudo completarse. Puedes intentar nuevamente.`,
        sound: "default",
        priority: "high",
        channelId: "pagos_v2",
        data: {
          categoria: "pagos",
          tipo,
          movimiento_id: chargeId,
          ruta: "/conductor/billetera",
        },
      }),
    );

    const resultado = await enviarPushExpo(
      mensajes,
      Deno.env.get("EXPO_ACCESS_TOKEN"),
    );

    const { error: errorCompletar } = await admin
      .from("push_webhook_events")
      .update({
        estado: "completado",
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", eventId);

    if (errorCompletar) {
      console.warn("[OPENPAY] No se pudo marcar evento completado:", errorCompletar.message);
    }

    if (resultado.tokensInvalidos.length > 0) {
      const { error: errorDelete } = await admin
        .from("push_tokens")
        .delete()
        .eq("usuario_id", usuarioId)
        .in("token", resultado.tokensInvalidos);

      if (errorDelete) {
        console.warn("[OPENPAY] No se pudieron limpiar tokens inválidos:", errorDelete.message);
      }
    }

    const dispositivosPorToken = new Map(
      dispositivos.map((d) => [d.token, d]),
    );

    const recibos = resultado.tickets.flatMap((ticket) => {
      if (ticket.status !== "ok" || !ticket.ticketId) {
        return [];
      }

      const dispositivo = dispositivosPorToken.get(ticket.token);

      if (!dispositivo) return [];

      return [{
        ticket_id: ticket.ticketId,
        usuario_id: usuarioId,
        push_token_id: dispositivo.id,
        categoria: "pagos",
        tipo,
        estado: "pendiente",
      }];
    });

    if (recibos.length > 0) {
      const { error } = await admin
        .from("push_receipts")
        .upsert(recibos, {
          onConflict: "ticket_id",
          ignoreDuplicates: true,
        });

      if (error) {
        console.error(
          "[OPENPAY] Error guardando recibos:",
          error.message,
        );
      }
    }

    return {
      duplicado: false,
      enviados: resultado.aceptadosPorExpo,
      fallidos: resultado.fallidos,
    };
  } catch (error) {
    const mensaje = error instanceof Error
      ? error.message
      : "Error enviando notificación de pago";

    try {
      await admin
        .from("push_webhook_events")
        .update({
          estado: "fallido",
          ultimo_error: mensaje,
          actualizado_en: new Date().toISOString(),
        })
        .eq("id", eventId);
    } catch (updateErr) {
      console.warn("[OPENPAY] No se pudo marcar push_webhook_events fallido:", updateErr);
    }

    throw error;
  }
}
