/**
 * Cuándo se enciende y se apaga el rastreo del conductor.
 * Ejecución: node --test tests/unit/modo_gps_conductor.test.js
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { decidirModoGps } from "../../src/features/conductores/utils/modoGps.ts";

const base = { userId: "u1", habilitado: true, estadoViaje: "ninguno", enLinea: true };

describe("decidirModoGps", () => {
  test("con viaje se rastrea aunque figure en pausa", () => {
    assert.equal(decidirModoGps({ ...base, estadoViaje: "activo", enLinea: false }), "viaje");
  });

  test("disponible sin viaje, o con un cobro pendiente", () => {
    assert.equal(decidirModoGps(base), "disponible");
    assert.equal(decidirModoGps({ ...base, estadoViaje: "cobro" }), "disponible");
  });

  test("en pausa o sin sesión se apaga", () => {
    assert.equal(decidirModoGps({ ...base, enLinea: false }), "apagado");
    assert.equal(decidirModoGps({ ...base, userId: null, estadoViaje: "activo" }), "apagado");
  });

  test("sin respuesta confirmada no se toca el rastreo", () => {
    for (const estadoViaje of ["cargando", "error"]) {
      assert.equal(decidirModoGps({ ...base, estadoViaje }), null);
    }
    assert.equal(decidirModoGps({ ...base, habilitado: false }), null);
  });
});
