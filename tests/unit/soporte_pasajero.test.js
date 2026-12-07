import assert from "node:assert/strict";
import test from "node:test";
import { leerConstancia, prepararReclamacion } from "../../src/features/soporte/utils/reclamacionPasajero.ts";
import { abrirWhatsAppPasajero, normalizarParametro } from "../../src/features/soporte/utils/canalesPasajero.ts";
import { ARTICULOS_AYUDA, buscarArticulosAyuda } from "../../src/features/soporte/data/centroAyuda.ts";

const entrada = { tipoReclamo: "queja", tipoDoc: "CE", numDoc: "AB-12345", nombreCompleto: "Pasajero de prueba",
  email: " Prueba@ejemplo.com ", telefono: "", direccion: "", montoReclamado: "2,50",
  descripcionHechos: "Descripción sintética para la prueba", pedidoConcreto: "Pedido sintético" };

test("C2-08 valida documento, correo y montos según el contrato", () => {
  const valido = prepararReclamacion(entrada).datos;
  assert.equal(valido.email, "prueba@ejemplo.com");
  assert.equal(valido.montoReclamado, 2.5);
  assert.equal(prepararReclamacion({ ...entrada, montoReclamado: "" }).datos.montoReclamado, null);
  for (const cambio of [{ montoReclamado: "-2" }, { montoReclamado: "1.234" }, { montoReclamado: "2x" },
    { tipoDoc: "DNI" }, { email: "prueba@" }, { direccion: "a".repeat(301) }]) {
    assert.ok(prepararReclamacion({ ...entrada, ...cambio }).error);
  }
});

test("C2-08 solo acepta constancia confirmada y conserva campos ausentes", () => {
  assert.equal(leerConstancia({ ok: false, codigo: "X" }), null);
  assert.equal(leerConstancia({ ok: true, codigo: " " }), null);
  assert.deepEqual(leerConstancia({ ok: true, codigo: "X", fecha: "inválida" }), { codigo: "X", id: null, fecha: null });
  assert.equal(leerConstancia({ ok: true, codigo: "X", id: "A", fecha: "2026-12-07T12:00:00Z" }).id, "A");
});

test("C2-08 busca en los pasos y normaliza parámetros sin aceptar múltiples destinos", () => {
  const a = ARTICULOS_AYUDA.find((articulo) => articulo.pasos?.some((paso) => paso.includes("constancia")));
  assert.ok(buscarArticulosAyuda("constancia").some((fila) => fila.id === a.id));
  assert.equal(normalizarParametro(["  pagos "]), "pagos");
  assert.equal(normalizarParametro(["pagos", "viajes"]), undefined);
});

test("C2-08 intenta el canal web si WhatsApp falla y reporta si no hay opción", async () => {
  const intentos = [];
  assert.equal(await abrirWhatsAppPasajero({
    canOpenURL: async () => true,
    openURL: async (url) => {
      intentos.push(url);
      if (url.startsWith("whatsapp:")) throw Error("sin aplicación");
    },
  }, "texto de prueba"), true);
  assert.equal(intentos.length, 2);
  assert.ok(intentos[1].includes("texto%20de%20prueba"));
  assert.equal(await abrirWhatsAppPasajero({
    canOpenURL: async () => false,
    openURL: async () => assert.fail("no debe abrir"),
  }, "texto"), false);
});

test("C2-08 no abre el reporte si cambia el contexto mientras comprueba el canal", async () => {
  let vigente = true;
  assert.equal(await abrirWhatsAppPasajero({
    canOpenURL: async () => {
      vigente = false;
      return true;
    },
    openURL: async () => assert.fail("no debe compartir datos de otra cuenta o viaje"),
  }, "reporte de prueba", () => vigente), false);
});
