import assert from "node:assert/strict";
import test from "node:test";
import { calcularRutaMototaxi, claveRuta } from "../../src/features/viajes/services/routingService.ts";
import { distanciaKm } from "../../src/features/viajes/utils/viaje.ts";

test("las microvariaciones comparten una entrada sin alterar las coordenadas del fetch", async (t) => {
  const origen = { latitude: -5.640001, longitude: -78.53 };
  const destino = { latitude: -5.7, longitude: -78.52 };
  const cercano = { ...origen, latitude: -5.640002 };
  assert.equal(claveRuta(origen, destino), claveRuta(cercano, destino));
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(url, /-5\.640001/);
    return { ok: true, json: async () => ({
      routes: [{ distance: 2500, geometry: { coordinates: [[-78.53, -5.64], [-78.52, -5.7]] } }],
    }) };
  });
  assert.equal((await calcularRutaMototaxi(origen, destino)).distanciaKm, 2.5);
  await calcularRutaMototaxi(cercano, destino);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(distanciaKm(origen, origen), 0);
});

test("cancelar una ruta aborta fetch sin iniciar otro intento", async (t) => {
  const abortar = new AbortController();
  const fetch = t.mock.method(globalThis, "fetch", (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("abortado")), { once: true });
    })
  );
  const ruta = calcularRutaMototaxi({ latitude: 1, longitude: 1 }, { latitude: 2, longitude: 2 }, abortar.signal);
  abortar.abort();
  await assert.rejects(ruta, /cancelada/);
  assert.equal(fetch.mock.callCount(), 1);
});

test("una respuesta sin distancia válida produce una línea de respaldo", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({ routes: [{ distance: null }] }),
  }));
  const origen = { latitude: 0, longitude: 0 };
  const destino = { latitude: 0, longitude: 1 };
  const resultado = await calcularRutaMototaxi(origen, destino);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(resultado.esRespaldo, true);
  assert.deepEqual(resultado.coordenadasRuta, [origen, destino]);
  assert.ok(resultado.distanciaKm > 111 && resultado.distanciaKm < 112);
});
