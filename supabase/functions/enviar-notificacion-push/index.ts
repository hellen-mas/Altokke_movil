/// <reference path="../deno.d.ts" />
import { createClient } from "@supabase/supabase-js";
import { enviarPushExpo, type ExpoPushMessage } from "../_shared/expoPush.ts";
import { compararEnTiempoConstante, partirEnLotes } from "../_shared/seguridad.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const respuestaJson = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: corsHeaders });

function textoLimitado(valor: unknown, maxLen: number): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  if (!limpio || limpio.length > maxLen) return null;
  return limpio;
}

function construirExtrasSeguros(datosExtra: unknown): Record<string, unknown> {
  if (!datosExtra || typeof datosExtra !== "object" || Array.isArray(datosExtra)) {
    return {};
  }
  const obj = datosExtra as Record<string, unknown>;
  const extras: Record<string, unknown> = {};
  if (typeof obj.tarifa === "number" && Number.isFinite(obj.tarifa) && obj.tarifa > 0) {
    extras.tarifa = obj.tarifa;
  }
  return extras;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return respuestaJson({ error: "Método no permitido." }, 405);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return respuestaJson({ error: "No autorizado." }, 401);
    }

    const token = authHeader.slice("Bearer ".length).trim();
    const url = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const webhookSecret = Deno.env.get("APPROVAL_WEBHOOK_SECRET");

    if (!url || !serviceRoleKey) {
      throw new Error("Variables de entorno SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY no configuradas.");
    }

    const admin = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const [coincideServiceRole, coincideWebhook] = await Promise.all([
      compararEnTiempoConstante(token, serviceRoleKey),
      webhookSecret ? compararEnTiempoConstante(req.headers.get("x-webhook-secret"), webhookSecret) : Promise.resolve(false),
    ]);
    const isServiceRole = coincideServiceRole || coincideWebhook;
    let authenticatedUserId: string | null = null;

    if (!isServiceRole) {
      const { data: userData, error: userError } = await admin.auth.getUser(token);
      if (userError || !userData?.user) {
        return respuestaJson({ error: "Token de sesión inválido o expirado." }, 401);
      }
      authenticatedUserId = userData.user.id;
    }

    const bodyRaw: unknown = await req.json().catch(() => null);
    if (!bodyRaw || typeof bodyRaw !== "object" || Array.isArray(bodyRaw)) {
      return respuestaJson({ error: "Cuerpo JSON inválido." }, 400);
    }

    const body = bodyRaw as Record<string, unknown>;
    const evento = typeof body.evento === "string" ? body.evento : "";
    const viajeId = textoLimitado(body.viajeId, 64);
    const usuarioDestinoId = textoLimitado(body.usuarioDestinoId, 64);
    const tituloCustom = textoLimitado(body.titulo, 120);
    const mensajeCustom = textoLimitado(body.mensaje, 300);
    const extrasSeguros = construirExtrasSeguros(body.datosExtra);

    if (!evento) {
      return respuestaJson({ error: "Falta el campo 'evento'." }, 400);
    }

    const tokensDestino: { id: string; usuario_id: string; token: string }[] = [];
    let tituloNotif = "";
    let cuerpoNotif = "";
    let destinoRuta: string | undefined;

    if (evento === "solicitud_viaje") {
      if (!viajeId) {
        return respuestaJson({ error: "Falta viajeId para solicitud_viaje." }, 400);
      }

      const { data: viaje, error: errViaje } = await admin
        .from("viajes")
        .select("id, pasajero_id, origen_texto, destino_texto, tarifa_estimada")
        .eq("id", viajeId)
        .maybeSingle();

      if (errViaje) throw errViaje;
      if (!viaje) {
        return respuestaJson({ error: "Viaje no encontrado." }, 404);
      }
      if (!isServiceRole && viaje.pasajero_id !== authenticatedUserId) {
        return respuestaJson({ error: "No autorizado para notificar sobre este viaje." }, 403);
      }

      const { data: conductores, error: errCond } = await admin
        .from("conductores_perfil")
        .select("usuario_id")
        .eq("en_linea", true)
        .eq("estado", "aprobado");

      if (errCond) throw errCond;
      if (!conductores?.length) {
        return respuestaJson({ ok: true, mensaje: "No hay conductores en línea disponibles.", enviados: 0 });
      }

      const idsConductores = conductores.map((c: { usuario_id: string }) => c.usuario_id);
      for (const chunkIds of partirEnLotes(idsConductores, 100)) {
        const { data: tokens, error: errorTokens } = await admin
          .from("push_tokens")
          .select("id, usuario_id, token")
          .in("usuario_id", chunkIds);
        if (errorTokens) throw errorTokens;
        if (tokens?.length) {
          tokensDestino.push(...(tokens as { id: string; usuario_id: string; token: string }[]));
        }
      }

      const tarifaTexto = viaje.tarifa_estimada != null ? `S/ ${Number(viaje.tarifa_estimada).toFixed(2)}` : "Tarifa a convenir";
      tituloNotif = "¡Nueva solicitud de mototaxi!";
      cuerpoNotif = `${viaje.origen_texto} ➔ ${viaje.destino_texto} (${tarifaTexto})`;
      destinoRuta = "solicitudes";
    } else if (evento === "contraoferta" || evento === "viaje_aceptado") {
      if (!viajeId) {
        return respuestaJson({ error: `Falta viajeId para ${evento}.` }, 400);
      }

      const { data: viaje, error: errViaje } = await admin
        .from("viajes")
        .select("id, pasajero_id, conductor_id, estado")
        .eq("id", viajeId)
        .maybeSingle();

      if (errViaje) throw errViaje;
      if (!viaje) {
        return respuestaJson({ error: "Viaje no encontrado." }, 404);
      }

      if (!isServiceRole) {
        const { data: conductorPerfil } = await admin
          .from("conductores_perfil")
          .select("estado")
          .eq("usuario_id", authenticatedUserId)
          .maybeSingle();

        if (!conductorPerfil || conductorPerfil.estado !== "aprobado") {
          return respuestaJson({ error: "Solo conductores aprobados pueden emitir ofertas o asignaciones." }, 403);
        }
        if (evento === "viaje_aceptado" && viaje.conductor_id !== authenticatedUserId) {
          return respuestaJson({ error: "No estás asignado como conductor de este viaje." }, 403);
        }
        if (evento === "contraoferta") {
          if (viaje.estado !== "buscando") {
            return respuestaJson({ error: "El viaje no está disponible para contraofertas." }, 400);
          }
          const { data: ofertaActiva, error: errorOferta } = await admin
            .from("contraofertas_viaje")
            .select("id")
            .eq("viaje_id", viajeId)
            .eq("conductor_id", authenticatedUserId)
            .eq("estado", "pendiente")
            .gt("expira_en", new Date().toISOString())
            .maybeSingle();
          if (errorOferta) throw errorOferta;
          if (!ofertaActiva) {
            return respuestaJson({ error: "No tienes una contraoferta pendiente para este viaje." }, 403);
          }
        }
      }

      const destinoId = viaje.pasajero_id as string | null;
      if (!destinoId) {
        return respuestaJson({ error: "No se identificó el pasajero a notificar." }, 400);
      }
      if (usuarioDestinoId && usuarioDestinoId !== destinoId) {
        return respuestaJson({ error: "El destinatario no coincide con el pasajero del viaje." }, 403);
      }

      const { data: tokens, error: errorTokens } = await admin.from("push_tokens").select("id, usuario_id, token").eq("usuario_id", destinoId);
      if (errorTokens) throw errorTokens;
      if (tokens?.length) tokensDestino.push(...(tokens as { id: string; usuario_id: string; token: string }[]));

      tituloNotif = tituloCustom ?? (evento === "viaje_aceptado" ? "¡Conductor asignado!" : "¡Nueva contraoferta recibida!");
      cuerpoNotif = mensajeCustom ?? (evento === "viaje_aceptado"
        ? "Un conductor aceptó tu solicitud y va en camino a recogerte."
        : "Un conductor te ha propuesto una nueva tarifa para tu viaje.");
      destinoRuta = evento === "contraoferta" ? "buscando-conductor" : "viaje-activo";
    } else if (evento === "chat_mensaje" || evento === "conductor_llegada") {
      if (!viajeId) {
        return respuestaJson({ error: `Falta viajeId para ${evento}.` }, 400);
      }

      const { data: viaje, error: errViaje } = await admin
        .from("viajes")
        .select("id, pasajero_id, conductor_id, estado")
        .eq("id", viajeId)
        .maybeSingle();

      if (errViaje) throw errViaje;
      if (!viaje) {
        return respuestaJson({ error: "Viaje no encontrado." }, 404);
      }

      const estadosActivos = ["aceptado", "en_camino_origen", "esperando_pasajero", "en_viaje"];
      if (!isServiceRole && !estadosActivos.includes(String(viaje.estado))) {
        return respuestaJson({ error: "El viaje no está en un estado activo para esta notificación." }, 400);
      }

      let destinoId: string | null = null;
      if (evento === "conductor_llegada") {
        if (!isServiceRole && viaje.conductor_id !== authenticatedUserId) {
          return respuestaJson({ error: "No eres el conductor de este viaje." }, 403);
        }
        destinoId = viaje.pasajero_id;
      } else {
        if (!isServiceRole) {
          const esPasajero = viaje.pasajero_id === authenticatedUserId;
          const esConductor = viaje.conductor_id === authenticatedUserId;
          if (!esPasajero && !esConductor) {
            return respuestaJson({ error: "No tienes autorización para enviar mensajes en este viaje." }, 403);
          }
          destinoId = esPasajero ? viaje.conductor_id : viaje.pasajero_id;
        } else {
          destinoId = usuarioDestinoId || (viaje.conductor_id ? viaje.conductor_id : viaje.pasajero_id);
        }
      }

      if (!destinoId) {
        return respuestaJson({ error: "Destinatario no especificado o sin contraparte en el viaje." }, 400);
      }
      if (usuarioDestinoId && usuarioDestinoId !== destinoId) {
        return respuestaJson({ error: "Destinatario no coincide con la contraparte del viaje." }, 403);
      }

      const { data: tokens, error: errorTokens } = await admin.from("push_tokens").select("id, usuario_id, token").eq("usuario_id", destinoId);
      if (errorTokens) throw errorTokens;
      if (tokens?.length) tokensDestino.push(...(tokens as { id: string; usuario_id: string; token: string }[]));

      tituloNotif = tituloCustom ?? (evento === "conductor_llegada" ? "¡Tu mototaxi ha llegado!" : "Nuevo mensaje de viaje");
      cuerpoNotif = mensajeCustom ?? (evento === "conductor_llegada"
        ? "El conductor te está esperando en el punto de encuentro."
        : "Tienes un mensaje nuevo.");
      destinoRuta = "viaje-activo";
    } else {
      return respuestaJson({ error: `Evento '${evento}' no reconocido o no autorizado.` }, 403);
    }

    if (tokensDestino.length === 0) {
      return respuestaJson({ ok: true, evento, notificacionesEnviadas: 0 });
    }

    const mensajes: ExpoPushMessage[] = tokensDestino.map((t) => ({
      to: t.token,
      title: tituloNotif,
      body: cuerpoNotif,
      channelId: "viajes_v3",
      sound: "altokke_viajes.wav",
      priority: "high",
      data: {
        ...extrasSeguros,
        categoria: "viajes",
        tipo: evento,
        destino: destinoRuta,
        viaje_id: viajeId,
        viajeId,
      },
    }));

    const resultado = await enviarPushExpo(mensajes, Deno.env.get("EXPO_ACCESS_TOKEN"));

    const recibos = resultado.tickets.flatMap((ticket, idx) => {
      const disp = tokensDestino[idx];
      if (ticket.status !== "ok" || !ticket.ticketId || !disp) return [];
      return [{
        ticket_id: ticket.ticketId,
        usuario_id: disp.usuario_id,
        push_token_id: disp.id,
        categoria: "viajes",
        tipo: evento,
        estado: "pendiente",
      }];
    });

    for (const chunkRecibos of partirEnLotes(recibos, 100)) {
      const { error } = await admin.from("push_receipts").upsert(chunkRecibos, { onConflict: "ticket_id", ignoreDuplicates: true });
      if (error) console.error("Error guardando recibos:", error.message);
    }

    const invalidos = new Set(resultado.tokensInvalidos);
    const idsInvalidos = tokensDestino.filter((d) => invalidos.has(d.token)).map((d) => d.id);
    for (const chunkIds of partirEnLotes(idsInvalidos, 100)) {
      const { error } = await admin.from("push_tokens").delete().in("id", chunkIds);
      if (error) console.warn("Error limpiando tokens inválidos:", error.message);
    }

    return respuestaJson({
      ok: true,
      evento,
      notificacionesEnviadas: resultado.aceptadosPorExpo,
      aceptadosPorExpo: resultado.aceptadosPorExpo,
      fallidos: resultado.fallidos,
    });
  } catch (err: unknown) {
    console.error("Error procesando notificación push:", err);
    return respuestaJson({ error: "No se pudo procesar la notificación." }, 503);
  }
});
