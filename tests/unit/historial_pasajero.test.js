import assert from "node:assert/strict";
import test from "node:test";
import { horasRegistradasViaje } from "../../src/features/viajes/utils/viajePasajero.ts";

test("C2-09 usa el inicio real y el fin registrado, nunca la aceptación como salida", () => {
  const horas = horasRegistradasViaje({
    aceptado_en: "2026-12-07T11:00:00Z", iniciado_en: "2026-12-07T11:05:00Z",
    finalizado_en: null, fin_viaje: "2026-12-07T11:18:00Z",
  });
  assert.equal(horas.inicio.toISOString(), "2026-12-07T11:05:00.000Z");
  assert.equal(horas.fin.toISOString(), "2026-12-07T11:18:00.000Z");
  assert.deepEqual(horasRegistradasViaje({ aceptado_en: "2026-12-07T11:00:00Z", finalizado_en: "inválido" }),
    { inicio: null, fin: null });
});
