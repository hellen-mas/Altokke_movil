
/// <reference path="../deno.d.ts" />
import { createClient } from "@supabase/supabase-js";
import { partirEnLotes } from "../_shared/seguridad.ts";
import { autorizarCronPush } from "./pushAuth.ts";

interface ReciboPendiente {
  id: string;
  ticket_id: string;
}

interface ResultadoRecibo {
  id: string;
  estado: "ok" | "error";
  codigo_error?: string;
  mensaje_error?: string;
}

interface ExpoPushReceipt {
  status: "ok" | "error";
  message?: string;
  details?: {
    error?: string;
  };
}

const EXPO_RECEIPTS_URL =
  "https://exp.host/--/api/v2/push/getReceipts";

const ANTIGUEDAD_MINIMA_MS = 15 * 60 * 1000;
const ANTIGUEDAD_MAXIMA_MS = 24 * 60 * 60 * 1000;

const responder = (data: unknown, status = 200) =>
  Response.json(data, { status });

async function consultarLoteExpo(
  lote: ReciboPendiente[],
  headers: Record<string, string>,
): Promise<Record<string, ExpoPushReceipt>> {
  const respuesta = await fetch(EXPO_RECEIPTS_URL, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers,
    body: JSON.stringify({ ids: lote.map((r) => r.ticket_id) }),
  });

  if (!respuesta.ok) {
    throw new Error(`Error consultando Expo Receipts: HTTP ${respuesta.status}`);
  }

  let resultado: { data?: unknown; errors?: unknown } | null;
  try {
    resultado = await respuesta.json();
  } catch {
    throw new Error("Expo Receipts devolvió una respuesta JSON inválida.");
  }

  if (resultado?.errors) {
    console.warn("[PUSH-RECEIPTS] Expo reportó errores parciales.");
  }

  if (!resultado?.data || typeof resultado.data !== "object" || Array.isArray(resultado.data)) {
    throw new Error("Expo no devolvió los recibos esperados.");
  }
  return resultado.data as Record<string, ExpoPushReceipt>;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return responder({ error: "Método no permitido" }, 405);
  }

  try {
    // 1. Validar acceso exclusivo del backend (cron vía x-webhook-secret o service_role vigente).
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const webhookSecret = Deno.env.get("APPROVAL_WEBHOOK_SECRET");

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Faltan las credenciales de Supabase.");
    }
    if (!webhookSecret) {
      console.warn("[PUSH-RECEIPTS] APPROVAL_WEBHOOK_SECRET no configurado; solo se aceptará SUPABASE_SERVICE_ROLE_KEY vigente.");
    }

    if (!(await autorizarCronPush(req, serviceRoleKey, webhookSecret))) {
      return responder({ error: "No autorizado" }, 401);
    }

    const supabaseAdmin = createClient(
      supabaseUrl,
      serviceRoleKey
    );

    // 2. Calcular los límites de consulta.
    const ahora = Date.now();

    const fechaDisponible = new Date(
      ahora - ANTIGUEDAD_MINIMA_MS
    ).toISOString();

    const fechaVencimiento = new Date(
      ahora - ANTIGUEDAD_MAXIMA_MS
    ).toISOString();

    const { data: lote, error: errorLote } = await supabaseAdmin.rpc("preparar_recibos_push", {
      p_fecha_disponible: fechaDisponible,
      p_fecha_vencimiento: fechaVencimiento,
    });
    if (errorLote || !Array.isArray(lote?.pendientes)) {
      throw new Error(errorLote?.message ?? "El lote de recibos es inválido.");
    }

    const recibos: ReciboPendiente[] = lote.pendientes;
    const recibosVencidos = lote.vencidos;

    if (recibos.length === 0) {
      return responder({
        ok: true,
        mensaje: "No hay recibos pendientes para consultar.",
        consultados: 0,
        vencidos: recibosVencidos,
      });
    }

    // 5. Preparar autenticación de Expo.
    const expoAccessToken = Deno.env.get("EXPO_ACCESS_TOKEN");

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    if (expoAccessToken) {
      headers.Authorization = `Bearer ${expoAccessToken}`;
    }

    const datosExpo = await consultarLoteExpo(recibos, headers);
    const resultados: ResultadoRecibo[] = [];
    let sinRecibo = 0;

    for (const registro of recibos) {
      const recibo = datosExpo[registro.ticket_id];
      if (recibo?.status === "ok") {
        resultados.push({ id: registro.id, estado: "ok" });
      } else if (recibo?.status === "error") {
        resultados.push({
          id: registro.id,
          estado: "error",
          codigo_error: typeof recibo.details?.error === "string" ? recibo.details.error : "UnknownError",
          mensaje_error: typeof recibo.message === "string" ? recibo.message : "Error de entrega informado por Expo.",
        });
      } else {
        sinRecibo++;
      }
    }

    let actualizados = 0;
    let errores = 0;
    let idsInvalidos: string[] = [];
    if (resultados.length) {
      const { data, error } = await supabaseAdmin.rpc("aplicar_resultados_recibos_push", {
        p_resultados: resultados,
      });
      if (error || !Array.isArray(data?.tokens_invalidos)) {
        throw new Error(error?.message ?? "El resultado del lote de recibos es inválido.");
      }
      actualizados = data.actualizados;
      errores = data.errores;
      idsInvalidos = data.tokens_invalidos;
    }

    // Mantener el retiro de dispositivos inválidos en bloques acotados.
    let tokensEliminados = 0;
    for (const chunkTokens of partirEnLotes(idsInvalidos, 100)) {
      const { error } = await supabaseAdmin
        .from("push_tokens")
        .delete()
        .in("id", chunkTokens);

      if (error) {
        console.warn("No se pudo eliminar dispositivos inválidos:", error.message);
      } else {
        tokensEliminados += chunkTokens.length;
      }
    }

    // 10. Resumen de ejecución.
    return responder({
      ok: true,
      consultados: recibos.length,
      actualizados,
      errores,
      sin_recibo_disponible: sinRecibo,
      recibos_vencidos: recibosVencidos,
      tokens_eliminados: tokensEliminados,
    });

  } catch (error: unknown) {
    console.error(
      "Error en procesar-push-receipts:",
      error
    );

    return responder({ error: "Error interno al procesar recibos push." }, 500);
  }
});
