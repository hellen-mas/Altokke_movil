/**
 * Recargas: orden anterior y mensajes por estado.
 * Ejecución: node --test tests/unit/recargas_conductor.test.js
 * Usa datos sintéticos e importa las funciones reales desde src/
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { decidirOrden, textoResultadoRecarga } from "../../src/features/finanzas/utils/estadoRecarga.ts";

describe("decidirOrden", () => {
  const pendiente = { monto: 10 };

  test("sin orden anterior se crea una nueva", () => {
    assert.equal(decidirOrden(null, null, 10), "nueva");
  });

  test("una orden ya resuelta se informa y no se cobra el monto nuevo", () => {
    assert.equal(decidirOrden(pendiente, "completado", 20), "informar_anterior");
    assert.equal(decidirOrden(pendiente, "fallido", 10), "informar_anterior");
  });

  test("con una orden incierta no se acepta otro monto", () => {
    assert.equal(decidirOrden(pendiente, null, 20), "bloquear");
    assert.equal(decidirOrden(pendiente, "pendiente", 20), "bloquear");
  });

  test("con el mismo monto se reintenta la misma orden", () => {
    assert.equal(decidirOrden(pendiente, "pendiente", 10), "reintentar_misma");
  });
});

describe("textoResultadoRecarga", () => {
  const base = { monto: 10, anterior: false };

  test("la orden anterior no se anuncia como cobro nuevo", () => {
    const texto = textoResultadoRecarga({ ...base, estado: "completado", anterior: true }, true);
    assert.equal(texto.titulo, "Recarga anterior confirmada");
    assert.match(texto.mensaje, /No se hizo un cobro nuevo/);
  });

  test("solo completado habla de acreditación", () => {
    for (const estado of ["pendiente", "revision_pendiente", "pago_aprobado_pendiente_acreditacion"]) {
      assert.doesNotMatch(textoResultadoRecarga({ ...base, estado }, true).mensaje, /Se acreditó/);
    }
  });

  test("avisa si el saldo no se pudo actualizar", () => {
    const texto = textoResultadoRecarga({ ...base, estado: "completado" }, false);
    assert.match(texto.mensaje, /No pudimos actualizar el saldo/);
  });

  test("una recarga rechazada muestra el motivo recibido", () => {
    const texto = textoResultadoRecarga({ ...base, estado: "fallido", mensaje: "Tarjeta sin fondos." }, true);
    assert.match(texto.mensaje, /Tarjeta sin fondos/);
  });
});
