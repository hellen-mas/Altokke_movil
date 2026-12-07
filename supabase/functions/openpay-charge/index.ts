
/// <reference path="../deno.d.ts" />
import { createClient } from "@supabase/supabase-js";
import {
  corsHeaders,
  montosIgualesCentavos,
  resolverBaseOpenpay,
  resolverCargoOpenpay,
  responder,
  utf8ABase64,
  validarCamposPayload,
  verificarConductorAutorizado,
  type Payload,
} from "./helpers.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return responder({ ok: false, error: "Método no permitido." }, 405);
  }

  const authorization = req.headers.get("Authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return responder({
      ok: false,
      error: "Se requiere una sesión autenticada.",
    }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  const merchantId = Deno.env.get("OPENPAY_MERCHANT_ID");
  const privateKey = Deno.env.get("OPENPAY_PRIVATE_KEY");

  if (!supabaseUrl || !anonKey || !serviceKey) {
    return responder({ ok: false, error: "Configuración de Supabase incompleta." }, 500);
  }
  if (!merchantId || !privateKey?.startsWith("sk_")) {
    return responder({ ok: false, error: "Configuración de Openpay incompleta." }, 500);
  }
  let payload: Payload;
  try {
    payload = await req.json();
  } catch {
    return responder({ ok: false, error: "Solicitud JSON inválida." }, 400);
  }

  const validacion = validarCamposPayload(payload);
  if (!validacion.valido || !validacion.token_id || !validacion.amount || !validacion.order_id || !validacion.device_session_id) {
    return responder({
      ok: false,
      error: validacion.error ?? "Datos inválidos.",
    }, 400);
  }
  const { token_id, amount, order_id, device_session_id } = validacion;

  // Openpay exige la IP del dispositivo para sus controles antifraude.
  // Se utiliza la IP recibida por el gateway, no una IP enviada en el JSON.
  const deviceIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-real-ip")?.trim();

  if (!deviceIp) {
    return responder({
      ok: false,
      error: "No se pudo obtener la IP del dispositivo.",
    }, 400);
  }

  try {
    // 1. Validar la sesión del conductor.
    const supabaseAuth = createClient(
      supabaseUrl,
      anonKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const jwt = authorization.slice("Bearer ".length);

    const {
      data: { user },
      error: authError,
    } = await supabaseAuth.auth.getUser(jwt);

    if (authError || !user) {
      return responder({
        ok: false,
        error: "La sesión no es válida o ha expirado.",
      }, 401);
    }

    // 2. Cliente administrativo del servidor.
    const supabaseAdmin = createClient(
      supabaseUrl,
      serviceKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const checkConductor = await verificarConductorAutorizado(supabaseAdmin, user.id, user.email);
    if (!checkConductor.ok) {
      return responder({ ok: false, error: checkConductor.error }, checkConductor.status);
    }
    const { telefono, ...usuario } = checkConductor;

    // 4. Registrar el intento antes de llamar a Openpay.
    const { data: intento, error: intentoError } =
      await supabaseAdmin.rpc(
        "crear_intento_recarga_openpay",
        {
          p_conductor_id: user.id,
          p_monto: amount,
          p_order_id: order_id,
        },
      );

    if (intentoError || !intento?.ok) {
      console.error("[OPENPAY] Error registrando intento:", intentoError?.message);
      const esConflicto = intentoError?.message?.toLowerCase().includes("otra operación") ?? false;

      return responder({
        ok: false,
        error: esConflicto
          ? "La orden ya pertenece a otra operación."
          : "No se pudo registrar el intento de recarga.",
      }, esConflicto ? 409 : 500);
    }

    // 5. Configurar autenticación Basic y URL según entorno.
    const openpayBase = resolverBaseOpenpay(
      Deno.env.get("OPENPAY_API_URL"),
      Deno.env.get("OPENPAY_SANDBOX"),
    );
    const baseUrl = `${openpayBase}/${merchantId}`;

    const authBasic = `Basic ${utf8ABase64(`${privateKey}:`)}`;

    const headers = {
      Authorization: authBasic,
      "Content-Type": "application/json",
      "X-Forwarded-For": deviceIp,
    };

    const resolucion = await resolverCargoOpenpay({
      intento,
      baseUrl,
      headers,
      token_id,
      amount,
      order_id,
      device_session_id,
      customer: {
        name: usuario.nombre,
        last_name: usuario.apellidos,
        phone_number: telefono,
        email: user.email,
      },
      supabaseAdmin,
      userId: user.id,
    });

    if (resolucion.kind === "response") {
      return resolucion.response;
    }

    const cargo = resolucion.cargo;

    // 7. Verificar la respuesta del proveedor.
    const estadoCargo = typeof cargo.status === "string" ? cargo.status.toLowerCase() : undefined;

    if (
      cargo.order_id !== order_id ||
      !montosIgualesCentavos(cargo.amount, amount) ||
      cargo.currency !== "PEN" ||
      !cargo.id
    ) {
      console.error("[OPENPAY] Respuesta no coincidente:", {
        order_id,
        cargo_id: cargo.id,
        estado: estadoCargo,
      });

      return responder({
        ok: true,
        estado: "revision_pendiente",
        order_id,
        mensaje: "El cargo requiere verificación manual. No repitas el pago.",
      });
    }

    if (estadoCargo === "failed" || estadoCargo === "cancelled") {
      const { data: rechazo, error: falloError } = await supabaseAdmin.rpc(
        "fallar_intento_recarga_openpay",
        {
          p_conductor_id: user.id,
          p_order_id: order_id,
        },
      );

      if (falloError || rechazo?.estado !== "fallido") {
        console.error("[OPENPAY] Rechazo sin confirmar en la base:", falloError?.message);
        return responder({
          ok: true, estado: "pendiente", order_id,
          mensaje: "La orden sigue pendiente de conciliación.",
        });
      }

      return responder({
        ok: false,
        estado: "fallido",
        error: cargo.error_message || "Openpay rechazó o canceló la operación.",
      }, 402);
    }

    if (estadoCargo !== "completed") {
      return responder({
        ok: true,
        estado: "pendiente",
        order_id,
        mensaje: "Openpay todavía está procesando la operación.",
      });
    }

    // 8. Acreditar el saldo únicamente después de confirmar el cargo.
    const { data: recarga, error: recargaError } =
      await supabaseAdmin.rpc(
        "confirmar_recarga_openpay",
        {
          p_conductor_id: user.id,
          p_monto: amount,
          p_order_id: order_id,
          p_charge_id: cargo.id,
        },
      );

    if (recargaError) {
      console.error(
        "[OPENPAY] Cargo aprobado, error de acreditación:",
        recargaError.message,
      );

      return responder({
        ok: true,
        estado: "pago_aprobado_pendiente_acreditacion",
        order_id,
        charge_id: cargo.id,
        mensaje: "El pago fue aprobado, pero la acreditación requiere revisión. No repitas el pago.",
      });
    }

    return responder({
      ok: true,
      estado: "completado",
      order_id,
      charge_id: cargo.id,
      recarga,
    });

  } catch (error: unknown) {
    console.error("[OPENPAY ERROR]", error);

    return responder({
      ok: false,
      error: "Ocurrió un error interno al procesar la recarga.",
    }, 500);
  }
});
