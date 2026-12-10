/**
 * Perfil del conductor: solo datos reales y fallos diferenciados.
 * Ejecución: node --test tests/unit/perfil_conductor.test.js
 * Usa datos sintéticos e importa las funciones reales desde src/
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { construirPerfil, perfilSinDatos } from "../../src/features/conductores/utils/perfilConductor.ts";

const ok = (data) => ({ data, error: null });

const lecturas = () => ({
  usuario: ok({
    id: "u1", nombre: "Conductor", apellidos: "De Prueba", telefono: "900000000",
    dni: "00000000", fecha_nacimiento: "2000-01-31", avatar_url: null, foto_url: null,
  }),
  perfil: ok({
    estado: "aprobado", en_linea: true, saldo_billetera: 0,
    calificacion_promedio: 4.5, viajes_completados: 3,
  }),
  vehiculo: ok({ placa: "TEST-01", marca: "Marca", modelo: "M1", color: "Azul", anio: null, capacidad: null }),
  documentos: ok([{ tipo: "SOAT", estado: "aprobado" }]),
});

describe("construirPerfil", () => {
  test("usa los datos leídos y no rellena los que faltan", () => {
    const perfil = construirPerfil(lecturas());
    assert.equal(perfil.fechaNacimiento, "31/01/2000");
    assert.equal(perfil.vehiculo.anio, null);
    assert.equal(perfil.documentos.soat, "APROBADO");
    assert.equal(perfil.documentos.licencia, undefined);
    assert.equal(perfil.saldoBilletera, 0); // un cero real se conserva
  });

  test("sin vehículo registrado no inventa uno", () => {
    const perfil = construirPerfil({ ...lecturas(), vehiculo: ok(null) });
    assert.equal(perfil.vehiculo, null);
  });

  test("si falla cualquiera de las cuatro lecturas, no arma el perfil", () => {
    for (const cual of ["usuario", "perfil", "vehiculo", "documentos"]) {
      const error = new Error(`fallo en ${cual}`);
      assert.throws(() => construirPerfil({ ...lecturas(), [cual]: { data: null, error } }), error);
    }
  });

  test("una cuenta sin fila de conductor es un error, no un perfil en verificación", () => {
    assert.throws(() => construirPerfil({ ...lecturas(), perfil: ok(null) }));
  });

  test("cada estado tiene su etiqueta", () => {
    const base = lecturas();
    const rechazado = construirPerfil({ ...base, perfil: ok({ ...base.perfil.data, estado: "rechazado" }) });
    assert.equal(rechazado.estado, "Solicitud observada");
    assert.equal(rechazado.identidadVerificada, false);
  });
});

describe("perfilSinDatos", () => {
  test("solo trae lo de la sesión", () => {
    const perfil = perfilSinDatos("u1", {
      nombreCompleto: "Conductor", apellidos: "", correo: "prueba@example.com", telefono: "", fotoUrl: null,
    });
    assert.equal(perfil.vehiculo, null);
    assert.equal(perfil.calificacion, null);
    assert.equal(perfil.estado, "");
    assert.equal(perfil.enLinea, false);
  });
});
