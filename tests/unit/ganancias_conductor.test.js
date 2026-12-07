/**
 * Ganancias del conductor por periodo, en hora de Perú.
 * Ejecución: node --test tests/unit/ganancias_conductor.test.js
 * Usa datos sintéticos e importa las funciones reales desde src/
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { inicioDePeriodos, resumirViajes } from "../../src/features/conductores/utils/resumenGanancias.ts";

// Miércoles 15 de julio de 2026, 10:00 en Perú
const AHORA = new Date("2026-07-15T15:00:00Z");

const viaje = (finalizado_en, tarifa_final = 10) => ({
  finalizado_en, tarifa_final, tarifa_estimada: 99, creado_en: finalizado_en,
});

describe("inicioDePeriodos", () => {
  test("hoy, lunes y primero de mes a medianoche de Perú", () => {
    const inicio = inicioDePeriodos(AHORA);
    assert.equal(inicio.hoy.toISOString(), "2026-07-15T05:00:00.000Z");
    assert.equal(inicio.semana.toISOString(), "2026-07-13T05:00:00.000Z");
    assert.equal(inicio.mes.toISOString(), "2026-07-01T05:00:00.000Z");
  });
});

describe("resumirViajes", () => {
  test("no mezcla dos semanas", () => {
    const resumen = resumirViajes(
      [viaje("2026-07-14T18:00:00Z", 8), viaje("2026-07-07T18:00:00Z", 20)],
      AHORA
    );
    assert.equal(resumen.totalSemana, 8);
    assert.equal(resumen.totalMes, 28);
    assert.deepEqual(resumen.porDia, [0, 8, 0, 0, 0, 0, 0]); // martes
  });

  test("las 11 p. m. de ayer en Perú no cuentan como hoy", () => {
    // 2026-07-15T04:00Z todavía es 14 de julio, 23:00, en Perú
    const resumen = resumirViajes([viaje("2026-07-15T04:00:00Z")], AHORA);
    assert.equal(resumen.totalHoy, 0);
    assert.equal(resumen.totalSemana, 10);
  });

  test("usa la tarifa final y, si falta, la estimada", () => {
    const resumen = resumirViajes([viaje("2026-07-15T12:00:00Z", null)], AHORA);
    assert.equal(resumen.totalHoy, 99);
    assert.equal(resumen.viajesCompletadosHoy, 1);
  });

  test("sin viajes el total es cero de verdad", () => {
    const resumen = resumirViajes([], AHORA);
    assert.equal(resumen.totalSemana, 0);
    assert.equal(resumen.promedioPorViaje, 0);
  });
});
