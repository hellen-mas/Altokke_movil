import assert from "node:assert/strict";
import test from "node:test";
import { formatearFechaHora, formatearHora, formatearSoles } from "../../src/shared/utils/formato.ts";
import { calcularEdad, interpretarFechaNacimiento } from "../../src/shared/utils/validaciones.ts";

test("distingue ceros, negativos e importes ausentes o inválidos", () => {
  assert.equal(formatearSoles(0), "S/ 0.00");
  assert.equal(formatearSoles(-1.25), "S/ -1.25");
  for (const monto of [NaN, Infinity, -Infinity, null, undefined]) {
    assert.equal(formatearSoles(monto), "Monto no disponible");
  }
});

test("formatea en Lima aunque la fecha esté expresada en UTC", () => {
  const fecha = new Date("2026-12-06T02:05:00Z");
  assert.equal(formatearHora(fecha), "9:05 p. m.");
  assert.equal(formatearFechaHora(fecha), "5 dic, 9:05 p. m.");
  assert.equal(formatearFechaHora(new Date(NaN)), "Fecha no disponible");
});

test("valida fecha civil, timestamps y límite de 18 años", () => {
  const hoy = new Date(2026, 11, 5, 12);
  assert.equal(calcularEdad("2008-12-05", hoy), 18);
  assert.equal(calcularEdad("2008-12-06", hoy), 17);
  assert.equal(interpretarFechaNacimiento("2008-02-30"), null);
  assert.equal(interpretarFechaNacimiento("2008-02-30T00:00:00Z"), null);
  assert.equal(interpretarFechaNacimiento("fecha inválida"), null);
  assert.equal(interpretarFechaNacimiento("2008-12-05T00:00:00Z")?.toISOString(), "2008-12-05T00:00:00.000Z");
});
