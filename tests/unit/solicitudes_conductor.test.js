/**
 * Cola de avisos, cerrojo y mensajes de las solicitudes del conductor.
 * Ejecución: node --test tests/unit/solicitudes_conductor.test.js
 * Usa datos sintéticos e importa las funciones reales desde src/
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  crearCerrojo,
  encolarSinDuplicar,
  mensajeParaConductor,
} from "../../src/features/viajes/utils/solicitudesConductor.ts";

const evento = (id) => ({ new: { id } });

describe("cerrojo contra doble toque", () => {
  test("el segundo toque se descarta hasta soltar", () => {
    const cerrojo = crearCerrojo();
    assert.equal(cerrojo.tomar(), true);
    assert.equal(cerrojo.tomar(), false);
    cerrojo.soltar();
    assert.equal(cerrojo.tomar(), true);
  });
});

describe("cola de avisos en espera", () => {
  test("no repite el mismo viaje", () => {
    const cola = [];
    encolarSinDuplicar(cola, evento("a"));
    encolarSinDuplicar(cola, evento("a"));
    assert.equal(cola.length, 1);
  });

  test("al llenarse descarta el más antiguo", () => {
    const cola = [];
    ["a", "b", "c"].forEach((id) => encolarSinDuplicar(cola, evento(id), 2));
    assert.deepEqual(cola.map((e) => e.new.id), ["b", "c"]);
  });
});

describe("mensajes para el conductor", () => {
  test("carrera tomada por otro", () => {
    assert.equal(
      mensajeParaConductor("Solicitud no disponible", "x"),
      "Esta carrera ya fue tomada o cancelada."
    );
  });

  test("fallo de red en español", () => {
    assert.match(mensajeParaConductor("TypeError: Network request failed", "x"), /Sin conexión/);
  });

  test("conserva el motivo del servidor y usa el texto por defecto si no hay", () => {
    assert.equal(mensajeParaConductor("Ya tienes un viaje activo", "x"), "Ya tienes un viaje activo");
    assert.equal(mensajeParaConductor(undefined, "x"), "x");
  });
});
