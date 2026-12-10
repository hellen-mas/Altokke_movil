import assert from "node:assert/strict";
import test from "node:test";
import { buscarLugares, crearCacheLru, leerCoordenadas } from "../../src/features/viajes/services/geocodingService.ts";

test("C2-05 separa coordenadas, ubicaciones fuera de rango y direcciones", () => {
  assert.deepEqual(leerCoordenadas("-5.123456789, -78.987654321"), {
    tipo: "punto", punto: { latitude: -5.123456789, longitude: -78.987654321 },
  });
  assert.equal(leerCoordenadas("91, -78").tipo, "invalida");
  assert.equal(leerCoordenadas("Jirón Amazonas, Lima").tipo, "texto");
});

test("C2-05 limita y vence las entradas de búsqueda", () => {
  let ahora = 0;
  const cache = crearCacheLru(50, 2, () => ahora);
  cache.guardar("a", 1);
  cache.guardar("b", 2);
  assert.equal(cache.leer("a"), 1);
  cache.guardar("c", 3);
  assert.equal(cache.leer("b"), undefined);
  ahora = 50;
  assert.equal(cache.leer("a"), undefined);
});

test("C2-05 diferencia vacío, 429 y 5xx, reutiliza caché y aborta la consulta", async (t) => {
  let estado = 200;
  let llamadas = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(new URL(url).hostname, "photon.komoot.io");
    llamadas++;
    return { ok: estado === 200, status: estado, json: async () => ({ features: [] }) };
  });
  assert.deepEqual(await buscarLugares("sin resultados de prueba"), []);
  assert.deepEqual(await buscarLugares("sin resultados de prueba"), []);
  assert.equal(llamadas, 1);
  estado = 429;
  await assert.rejects(buscarLugares("saturación de prueba"), { tipo: "limite" });
  estado = 503;
  await assert.rejects(buscarLugares("error de prueba"), { tipo: "servidor" });
  const control = new AbortController();
  control.abort();
  await assert.rejects(buscarLugares("abortada de prueba", undefined, control.signal), /cancelada/);
  assert.equal(llamadas, 3);
});

test("C2-05 vence la consulta aunque el proveedor no responda al aborto", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let peticion;
  t.mock.method(globalThis, "fetch", (_, opciones) => {
    peticion = opciones.signal;
    return new Promise(() => {});
  });
  const busqueda = assert.rejects(buscarLugares("timeout controlado"), { tipo: "timeout" });
  t.mock.timers.tick(4500);
  await busqueda;
  assert.equal(peticion.aborted, true);
});
