import assert from "node:assert/strict";
import test from "node:test";
import { autorizarCronPush } from "../../supabase/functions/procesar-push-receipts/pushAuth.ts";
import {
  montosIgualesCentavos,
  resolverBaseOpenpay,
  utf8ABase64,
  verificarBasicAuthConstante,
} from "../../supabase/functions/openpay-webhook/webhookHelpers.ts";
import {
  consultarCargoOpenpay,
  montosIgualesCentavos as montosIgualesCharge,
  resolverBaseOpenpay as resolverBaseCharge,
  resolverCargoOpenpay,
  validarCamposPayload,
  verificarConductorAutorizado,
} from "../../supabase/functions/openpay-charge/helpers.ts";
import {
  compararEnTiempoConstante,
  esOrigenWebReal,
  partirEnLotes,
} from "../../supabase/functions/_shared/seguridad.ts";

test("procesar-push-receipts rechaza secretos faltantes, vacíos o JWT distinto al service_role", async () => {
  const sinHeaders = new Request("https://example.supabase.co/functions/v1/procesar-push-receipts", {
    method: "POST",
  });
  assert.equal(await autorizarCronPush(sinHeaders, "srv_secret", "wh_secret"), false);
  assert.equal(await autorizarCronPush(sinHeaders, undefined, undefined), false);

  const jwtLegacySinSecreto = new Request("https://example.supabase.co/functions/v1/procesar-push-receipts", {
    method: "POST",
    headers: { Authorization: "Bearer legacy.jwt.token", "x-webhook-secret": "" },
  });
  assert.equal(await autorizarCronPush(jwtLegacySinSecreto, "sb_secret_nuevo", undefined), false);
  assert.equal(await autorizarCronPush(jwtLegacySinSecreto, "sb_secret_nuevo", ""), false);

  const bearerVacio = new Request("https://example.supabase.co/functions/v1/procesar-push-receipts", {
    method: "POST",
    headers: { Authorization: "Bearer " },
  });
  assert.equal(await autorizarCronPush(bearerVacio, "", "wh_secret"), false);
});

test("procesar-push-receipts autoriza x-webhook-secret del cron y service_role vigente", async () => {
  const conCronSecret = new Request("https://example.supabase.co/functions/v1/procesar-push-receipts", {
    method: "POST",
    headers: {
      "x-webhook-secret": "wh_secret_ñ",
    },
  });
  assert.equal(await autorizarCronPush(conCronSecret, "sb_secret_nuevo", "wh_secret_ñ"), true);

  const conServiceRole = new Request("https://example.supabase.co/functions/v1/procesar-push-receipts", {
    method: "POST",
    headers: { Authorization: "Bearer sb_secret_nuevo" },
  });
  assert.equal(await autorizarCronPush(conServiceRole, "sb_secret_nuevo", "wh_secret"), true);
});

test("openpay-webhook valida Basic Auth UTF-8 en tiempo constante y compara montos sin coerciones falsas", async () => {
  const esperado = `Basic ${utf8ABase64("usr_peñ:páss_€1")}`;
  assert.equal(await verificarBasicAuthConstante(esperado, "usr_peñ", "páss_€1"), true);
  assert.equal(await verificarBasicAuthConstante("Basic invalido", "usr_peñ", "páss_€1"), false);
  assert.equal(await verificarBasicAuthConstante(null, "usr_peñ", "páss_€1"), false);

  for (const fn of [montosIgualesCentavos, montosIgualesCharge]) {
    assert.equal(fn(10.1 + 0.2, 10.3), true);
    assert.equal(fn("25.50", 25.5), true);
    assert.equal(fn(25.5, 25.51), false);
    assert.equal(fn(null, 0), false);
    assert.equal(fn("", 0), false);
    assert.equal(fn("   ", 0), false);
    assert.equal(fn(false, 0), false);
    assert.equal(fn(Infinity, Infinity), false);
    assert.equal(fn(NaN, 10), false);
  }
});

test("resolverBaseOpenpay respeta sandbox por defecto y permite producción por entorno", () => {
  for (const fn of [resolverBaseOpenpay, resolverBaseCharge]) {
    assert.equal(fn(undefined, undefined), "https://sandbox-api.openpay.pe/v1");
    assert.equal(fn("   ", "true"), "https://sandbox-api.openpay.pe/v1");
    assert.equal(fn(undefined, "FALSE"), "https://api.openpay.pe/v1");
    assert.equal(fn("https://custom.openpay.pe/v1/", "false"), "https://custom.openpay.pe/v1");
  }
});

test("openpay-charge valida payload, rechaza placeholders de teléfono y maneja respuestas no-JSON", async () => {
  assert.equal(validarCamposPayload(null).valido, false);
  assert.equal(
    validarCamposPayload({
      token_id: "          ",
      device_session_id: "a".repeat(32),
      order_id: "altokke_orden_12345",
      amount: 15.5,
    }).valido,
    false,
  );
  assert.equal(
    validarCamposPayload({
      token_id: "tok_1234567890",
      device_session_id: "a".repeat(16),
      order_id: "altokke_orden_12345",
      amount: 15.5,
    }).valido,
    true,
  );
  assert.equal(
    validarCamposPayload({
      token_id: "tok_1234567890",
      device_session_id: "a".repeat(65),
      order_id: "altokke_orden_12345",
      amount: 15.5,
    }).valido,
    false,
  );

  const mockAdminSinTelefono = {
    from: (tabla) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            tabla === "usuarios"
              ? {
                  data: {
                    rol: "conductor",
                    nombre: "Ana",
                    apellidos: "Ruiz",
                    telefono: "Sin numero - 12345678-9012",
                    estado_cuenta: "activo",
                  },
                  error: null,
                }
              : { data: { estado: "aprobado" }, error: null },
        }),
      }),
    }),
  };
  const check = await verificarConductorAutorizado(mockAdminSinTelefono, "u1", "ana@altokke.pe");
  assert.equal(check.ok, false);
  assert.equal(check.status, 400);

  const fetchOriginal = globalThis.fetch;
  try {
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("/charges?")) {
        throw new Error("timeout GET /charges");
      }
      return new Response(JSON.stringify({ description: "Fondos insuficientes", error_code: 3003 }), { status: 402 });
    };
    let falloRegistrado = false;
    const resolucion = await resolverCargoOpenpay({
      intento: { duplicada: false },
      baseUrl: "https://sandbox-api.openpay.pe/v1/m",
      headers: {},
      token_id: "tok_1234567890",
      amount: 20,
      order_id: "ord_1234567890",
      device_session_id: "a".repeat(32),
      customer: { name: "Ana", last_name: "Ruiz", phone_number: "911222333", email: "ana@altokke.pe" },
      supabaseAdmin: {
        rpc: async () => {
          falloRegistrado = true;
          return { error: null };
        },
      },
      userId: "u1",
    });
    assert.equal(falloRegistrado, true);
    assert.equal(resolucion.kind, "response");
    assert.equal(resolucion.response.status, 402);

    globalThis.fetch = async (input) => String(input).includes("/charges?")
      ? Response.json([])
      : new Response("<html>Unauthorized</html>", { status: 403 });
    falloRegistrado = false;
    const pendiente = await resolverCargoOpenpay({
      intento: { duplicada: false },
      baseUrl: "https://sandbox-api.openpay.pe/v1/m",
      headers: {},
      token_id: "tok_1234567890",
      amount: 20,
      order_id: "ord_1234567890",
      device_session_id: "a".repeat(32),
      customer: { name: "Ana", last_name: "Ruiz", phone_number: "911222333" },
      supabaseAdmin: { rpc: async () => { falloRegistrado = true; return { error: null }; } },
      userId: "u1",
    });
    assert.equal(falloRegistrado, false);
    assert.equal(pendiente.kind, "response");
    assert.equal((await pendiente.response.json()).estado, "pendiente");

    globalThis.fetch = async () => new Response("<html>Bad Gateway</html>", { status: 200 });
    assert.equal(await consultarCargoOpenpay("https://sandbox-api.openpay.pe/v1/m", "ord_1", {}), null);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test("seguridad compartida protege detección de origen web, partición de lotes y comparación constante", async () => {
  assert.equal(esOrigenWebReal(new Request("https://api.test", { headers: { Origin: "http://localhost:8081" } })), false);
  assert.equal(esOrigenWebReal(new Request("https://api.test", { headers: { Origin: "https://evil-localhost.com" } })), true);
  assert.equal(esOrigenWebReal(new Request("https://api.test", { headers: { Origin: "file://" } })), false);
  assert.equal(esOrigenWebReal(new Request("https://api.test")), false);

  assert.deepEqual(partirEnLotes([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(await compararEnTiempoConstante("clave_ñ_1", "clave_ñ_1"), true);
  assert.equal(await compararEnTiempoConstante("clave_ñ_1", "clave_ñ_2"), false);
  assert.equal(await compararEnTiempoConstante(null, "clave"), false);
});
