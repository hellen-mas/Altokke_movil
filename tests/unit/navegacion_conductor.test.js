/**
 * Viaje en curso del conductor: coordenadas, navegación y tiempo de espera.
 * Ejecución: node --test tests/unit/navegacion_conductor.test.js
 * Usa datos sintéticos e importa las funciones reales desde src/
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  metaDeNavegacion,
  puntoValido,
  tiempoEsperando,
  urlNavegacion,
} from "../../src/features/viajes/utils/navegacionConductor.ts";

describe("puntoValido", () => {
  test("acepta coordenadas reales", () => {
    assert.deepEqual(puntoValido(-5.64, -78.53), { latitude: -5.64, longitude: -78.53 });
  });

  test("rechaza coordenadas ausentes, imposibles o en cero", () => {
    for (const [lat, lng] of [[null, -78], [-5, undefined], [NaN, -78], [95, 0], [0, 200], [0, 0]]) {
      assert.equal(puntoValido(lat, lng), null, `${lat}, ${lng}`);
    }
  });
});

describe("metaDeNavegacion", () => {
  test("va a la recogida antes de subir al pasajero y al destino durante el viaje", () => {
    assert.equal(metaDeNavegacion("aceptado"), "recogida");
    assert.equal(metaDeNavegacion("en_camino_origen"), "recogida");
    assert.equal(metaDeNavegacion("en_viaje"), "destino");
  });

  test("esperando o finalizado no se navega", () => {
    assert.equal(metaDeNavegacion("esperando_pasajero"), null);
    assert.equal(metaDeNavegacion("finalizado"), null);
  });

  test("el enlace lleva las coordenadas del punto", () => {
    assert.match(urlNavegacion({ latitude: -5.64, longitude: -78.53 }), /destination=-5\.64,-78\.53/);
  });
});

describe("tiempoEsperando", () => {
  const llegada = "2026-12-07T10:00:00+00:00";
  const ahora = Date.parse("2026-12-07T10:02:05+00:00");

  test("cuenta desde la fecha del servidor", () => {
    assert.equal(tiempoEsperando(llegada, ahora), "02:05");
  });

  test("sin fecha no inventa un tiempo", () => {
    assert.equal(tiempoEsperando(null, ahora), null);
    assert.equal(tiempoEsperando("sin fecha", ahora), null);
  });

  test("un reloj del celular atrasado no da tiempo negativo", () => {
    assert.equal(tiempoEsperando(llegada, Date.parse(llegada) - 5000), "00:00");
  });
});
