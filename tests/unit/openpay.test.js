import assert from "node:assert/strict";
import test from "node:test";
import { validarCamposPayload } from "../../supabase/functions/openpay-charge/helpers.ts";

const recarga = {
  token_id: "token_de_prueba",
  device_session_id: "a".repeat(32),
  order_id: "altokke_orden_de_prueba",
  amount: 2.55,
};

test("Openpay acepta valores válidos con dos decimales", () => {
  assert.equal(validarCamposPayload(recarga).valido, true);
});

test("Openpay rechaza un JSON nulo y montos inválidos", () => {
  assert.equal(validarCamposPayload(null).valido, false);
  for (const amount of [NaN, Infinity, 0.99, 2.551, 100000]) {
    assert.equal(validarCamposPayload({ ...recarga, amount }).valido, false);
  }
});
