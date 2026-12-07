/**
 * Registro del conductor: qué se guarda en el celular como borrador.
 * Ejecución: node --test tests/unit/registro_conductor.test.js
 * Usa datos sintéticos e importa las funciones reales desde src/
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { borradorSeguro, hayBorrador } from "../../src/features/conductores/utils/borradorRegistro.ts";

describe("borradorSeguro", () => {
  const formulario = {
    nombre: "Persona",
    apellidos: "De Prueba",
    dni: "00000000",
    correo: "prueba@example.test",
    contrasena: "ClaveDePrueba#2026",
    confirmarContrasena: "ClaveDePrueba#2026",
    telefono: "900000000",
    foto: "file:///foto.jpg",
    dniFrente: "file:///dni.jpg",
    selfie: "file:///selfie.jpg",
    placa: "AB-1234",
    marca: "Bajaj",
    modelo: "RE",
    anio: "2022",
    color: "Rojo",
    capacidad: "3",
  };

  test("no guarda DNI, contraseñas, fotos ni documentos", () => {
    const guardado = borradorSeguro(formulario);
    for (const campo of ["dni", "contrasena", "confirmarContrasena", "foto", "dniFrente", "selfie"]) {
      assert.equal(campo in guardado, false, `se guardó ${campo}`);
    }
  });

  test("conserva contacto y vehículo", () => {
    const guardado = borradorSeguro(formulario);
    assert.equal(guardado.correo, "prueba@example.test");
    assert.equal(guardado.placa, "AB-1234");
  });
});

describe("hayBorrador", () => {
  test("sin nada guardado no se avisa", () => {
    assert.equal(hayBorrador(undefined), false);
    assert.equal(hayBorrador({ correo: "", telefono: "", placa: "" }), false);
  });

  test("con algún dato escrito sí se avisa", () => {
    assert.equal(hayBorrador({ telefono: "900000000" }), true);
  });
});
