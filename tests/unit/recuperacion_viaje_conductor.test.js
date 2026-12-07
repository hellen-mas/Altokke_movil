/**
 * Recuperación del viaje activo y del cobro del conductor.
 * Ejecución: node --test tests/unit/recuperacion_viaje_conductor.test.js
 * Usa datos sintéticos e importa las funciones reales desde src/
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  resolverEstadoViaje,
  aplicarCambioViaje,
  quitarViaje,
} from "../../src/features/conductores/utils/recuperacionViaje.ts";

const carrera = { id: "a", estado: "en_viaje", pago_estado: null };
const cobro = { id: "b", estado: "finalizado", pago_estado: "pendiente" };
const vacio = { activo: null, cobroPendiente: null };

describe("resolverEstadoViaje", () => {
  test("carrera activa", () => {
    assert.equal(resolverEstadoViaje({ ...vacio, activo: carrera }, false), "activo");
  });

  test("cobro pendiente", () => {
    assert.equal(resolverEstadoViaje({ ...vacio, cobroPendiente: cobro }, false), "cobro");
  });

  test("si coinciden, gana la carrera", () => {
    assert.equal(resolverEstadoViaje({ activo: carrera, cobroPendiente: cobro }, false), "activo");
  });

  test("ninguno solo con una respuesta válida", () => {
    assert.equal(resolverEstadoViaje(vacio, false), "ninguno");
    assert.equal(resolverEstadoViaje(undefined, false), "cargando");
  });

  test("un error no se presenta como ausencia de viaje", () => {
    assert.equal(resolverEstadoViaje(undefined, true), "error");
    assert.equal(resolverEstadoViaje(vacio, true), "error");
  });

  test("un viaje ya conocido se conserva aunque falle el refresco", () => {
    assert.equal(resolverEstadoViaje({ ...vacio, activo: carrera }, true), "activo");
  });
});

describe("aplicarCambioViaje y quitarViaje", () => {
  test("al finalizar, la carrera pasa a cobro pendiente", () => {
    const finalizado = { ...carrera, estado: "finalizado", pago_estado: "pendiente" };
    assert.deepEqual(aplicarCambioViaje({ ...vacio, activo: carrera }, finalizado), {
      activo: null,
      cobroPendiente: finalizado,
    });
  });

  test("histórico sin pago_estado o ya recibido no queda pendiente", () => {
    for (const pago_estado of [null, "recibido"]) {
      const finalizado = { ...cobro, pago_estado };
      assert.deepEqual(aplicarCambioViaje({ ...vacio, cobroPendiente: cobro }, finalizado), vacio);
    }
  });

  test("si el pasajero cancela, deja de haber carrera", () => {
    const cancelado = { ...carrera, estado: "cancelado_pasajero" };
    assert.deepEqual(aplicarCambioViaje({ ...vacio, activo: carrera }, cancelado), vacio);
  });

  test("una respuesta atrasada no hace retroceder la carrera", () => {
    const datos = { ...vacio, activo: carrera };
    assert.equal(aplicarCambioViaje(datos, { ...carrera, estado: "aceptado" }), datos);

    const conCobro = { ...vacio, cobroPendiente: cobro };
    assert.equal(aplicarCambioViaje(conCobro, { ...cobro, estado: "en_viaje" }), conCobro);
  });

  test("avanzar de etapa sí se aplica", () => {
    const aceptada = { ...carrera, estado: "aceptado" };
    const enCamino = { ...carrera, estado: "en_camino_origen" };
    assert.deepEqual(aplicarCambioViaje({ ...vacio, activo: aceptada }, enCamino), {
      activo: enCamino,
      cobroPendiente: null,
    });
  });

  test("quitar el cobro confirmado no toca la carrera", () => {
    assert.deepEqual(quitarViaje({ activo: carrera, cobroPendiente: cobro }, "b"), {
      activo: carrera,
      cobroPendiente: null,
    });
  });
});
