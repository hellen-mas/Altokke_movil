/// <reference path="../deno.d.ts" />
import { createClient } from "@supabase/supabase-js";
import {
  calcularSha256Hex,
  esOrigenWebReal,
  obtenerIpCliente,
  validarTurnstile,
} from "../_shared/seguridad.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, cf-turnstile-response",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TIPOS_RECLAMO = new Set(["queja", "reclamo"]);
const TIPOS_DOC = new Set(["DNI", "CE", "PASAPORTE", "RUC", "OTRO"]);

function responder(datos: Record<string, unknown>, status = 200): Response {
  return Response.json(datos, {
    status,
    headers: corsHeaders,
  });
}

function leerCadena(valor: unknown, maxLen: number): string {
  if (typeof valor !== "string") return "";
  const limpio = valor.trim();
  return limpio.length <= maxLen ? limpio : "";
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return responder({ ok: false, error: "Método no permitido." }, 405);
  }

  let payloadRaw: unknown;
  try {
    payloadRaw = await req.json();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "JSON inválido";
    return responder({ ok: false, error: `Cuerpo de solicitud inválido: ${msg}` }, 400);
  }

  if (!payloadRaw || typeof payloadRaw !== "object" || Array.isArray(payloadRaw)) {
    return responder({ ok: false, error: "Cuerpo de solicitud inválido." }, 400);
  }

  const p = payloadRaw as Record<string, unknown>;
  const tipoReclamo = p.tipoReclamo === undefined ? "reclamo" : leerCadena(p.tipoReclamo, 15);
  const tipoDoc = p.tipoDoc === undefined ? "DNI" : leerCadena(p.tipoDoc, 15);
  const nombreCompleto = leerCadena(p.nombreCompleto, 200);
  const numDoc = leerCadena(p.numDoc, 30);
  const email = leerCadena(p.email, 200).toLowerCase();
  const telefono = leerCadena(p.telefono ?? "", 30);
  const direccion = leerCadena(p.direccion ?? "", 300);
  const descripcionHechos = leerCadena(p.descripcionHechos, 4000);
  const pedidoConcreto = leerCadena(p.pedidoConcreto, 2000);
  const codigoViaje = typeof p.codigoViaje === "string" ? leerCadena(p.codigoViaje, 80) : "";

  if ((p.telefono != null && typeof p.telefono !== "string") ||
    (p.direccion != null && typeof p.direccion !== "string") ||
    (p.codigoViaje != null && typeof p.codigoViaje !== "string") ||
    (typeof p.telefono === "string" && p.telefono.trim().length > 30) ||
    (typeof p.direccion === "string" && p.direccion.trim().length > 300) ||
    (typeof p.codigoViaje === "string" && p.codigoViaje.trim().length > 80)) {
    return responder({ ok: false, error: "Teléfono, dirección o código de viaje inválido." }, 400);
  }

  if (!TIPOS_RECLAMO.has(tipoReclamo) || !TIPOS_DOC.has(tipoDoc)) {
    return responder({ ok: false, error: "Tipo de reclamo o documento inválido." }, 400);
  }

  if (!nombreCompleto || !numDoc || !email || !descripcionHechos || !pedidoConcreto) {
    return responder({ ok: false, error: "Faltan campos obligatorios para registrar la reclamación." }, 400);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return responder({ ok: false, error: "El correo electrónico ingresado no es válido." }, 400);
  }

  let montoReclamado = 0;
  if (p.montoReclamado != null && p.montoReclamado !== "") {
    const valor = p.montoReclamado;
    const texto = typeof valor === "number" ? String(valor) : leerCadena(valor, 12);
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(texto)) {
      return responder({ ok: false, error: "El monto reclamado es inválido." }, 400);
    }
    montoReclamado = Number(texto);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !supabaseServiceKey) {
    console.error("[CONFIG ERROR] Faltan variables de Supabase en Edge Function.");
    return responder({ ok: false, error: "Error de configuración interna en servidor." }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const rawIp = obtenerIpCliente(req);
  const ipHashHex = await calcularSha256Hex(`${rawIp}altokke_reclamaciones_salt`);

  // Validación Cloudflare Turnstile antes de consumir cuota cuando el canal es web o envía token
  const isDev = Deno.env.get("ENVIRONMENT") === "development" || Deno.env.get("BYPASS_TURNSTILE") === "true";
  const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY") || Deno.env.get("CF_TURNSTILE_SECRET_KEY");
  const turnstileToken = typeof p.turnstileToken === "string"
    ? p.turnstileToken.trim()
    : (req.headers.get("cf-turnstile-response")?.trim() || "");

  if (!isDev && turnstileSecret && (turnstileToken || esOrigenWebReal(req))) {
    if (!turnstileToken) {
      return responder({ ok: false, error: "Token de verificación anti-bot (Turnstile) requerido para envíos web." }, 403);
    }
    try {
      const checkTs = await validarTurnstile(turnstileSecret, turnstileToken, rawIp, false);
      if (!checkTs.ok) {
        return responder({ ok: false, error: checkTs.error ?? "Validación anti-bot fallida." }, checkTs.status);
      }
    } catch (turnstileErr: unknown) {
      console.error("[TURNSTILE ERROR]", turnstileErr instanceof Error ? turnstileErr.message : String(turnstileErr));
      return responder({ ok: false, error: "Error de verificación anti-bot en el servidor." }, 502);
    }
  }

  // Rate Limiting persistente en PostgreSQL (máximo 3 reclamos por IP cada hora)
  try {
    const { data: rlData, error: rlError } = await supabaseAdmin.rpc("verificar_rate_limit", {
      p_ip_hash: ipHashHex,
      p_endpoint: "registrar-reclamacion",
      p_max_intentos: 3,
      p_ventana_segundos: 3600,
    });

    if (rlError || !rlData || typeof rlData.permitido !== "boolean") {
      console.error("[RATE LIMIT DB ERROR]", rlError?.message || "Respuesta inválida");
      return responder({ ok: false, error: "No se pudo validar el límite de solicitudes. Inténtalo más tarde." }, 503);
    }

    if (rlData.permitido === false) {
      return responder(
        { ok: false, error: "Has alcanzado el límite de 3 reclamaciones por hora desde esta dirección de red. Por favor intenta más tarde." },
        429,
      );
    }
  } catch (errRateLimit) {
    console.error("[RATE LIMIT DB ERROR]", errRateLimit);
    return responder({ ok: false, error: "No se pudo validar el límite de solicitudes. Inténtalo más tarde." }, 503);
  }

  const hechosCompletos = codigoViaje
    ? `${descripcionHechos} [Viaje ID: ${codigoViaje}]`
    : descripcionHechos;

  const { data, error } = await supabaseAdmin.rpc("registrar_reclamacion_publica", {
    p_tipo_reclamo: tipoReclamo,
    p_consumidor_nombre: nombreCompleto,
    p_consumidor_tipo_doc: tipoDoc,
    p_consumidor_dni: numDoc,
    p_consumidor_email: email,
    p_consumidor_telefono: telefono,
    p_consumidor_direccion: direccion,
    p_monto_reclamado: montoReclamado,
    p_descripcion_hechos: hechosCompletos,
    p_pedido_concreto: pedidoConcreto,
    p_ip_hash: ipHashHex,
  });

  if (error) {
    console.error("[RPC ERROR]", error);
    return responder({ ok: false, error: error.message || "Error al registrar la reclamación en base de datos." }, 400);
  }

  const resultado = data as { ok?: boolean; id?: string; codigo?: string; fecha?: string } | null;
  if (!resultado?.codigo) {
    return responder({ ok: false, error: "No se generó el correlativo de constancia." }, 500);
  }

  return responder({
    ok: true,
    id: resultado.id,
    codigo: resultado.codigo,
    fecha: resultado.fecha || new Date().toISOString(),
  });
});
