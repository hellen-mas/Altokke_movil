import test from "node:test";
import assert from "node:assert/strict";
import { normalizarTelefonoPeruano, resolverPerfilAcceso } from "../../src/features/autenticacion/utils/estadoPerfil.ts";

test("C2-06 distingue error, perfil ausente y perfil verificado", () => {
  assert.deepEqual(resolverPerfilAcceso(null, new Error("red")), { tipo: "error" });
  assert.deepEqual(resolverPerfilAcceso(null, null), { tipo: "incompleto" });
  assert.deepEqual(resolverPerfilAcceso({ rol: "pasajero", dni: "00000000" }, null), { tipo: "valido", rol: "pasajero" });
  assert.deepEqual(resolverPerfilAcceso({ rol: "pasajero", dni: "12345" }, null), { tipo: "incompleto" });
});

test("C2-06 normaliza el prefijo peruano y conserva entradas inválidas para rechazarlas", () => {
  assert.equal(normalizarTelefonoPeruano("+51 (912) 345-678"), "912345678");
  assert.equal(normalizarTelefonoPeruano("9123456789"), "9123456789");
  assert.equal(normalizarTelefonoPeruano("51 912345678"), "912345678");
  assert.equal(normalizarTelefonoPeruano("9123x45678"), "9123x45678");
});
