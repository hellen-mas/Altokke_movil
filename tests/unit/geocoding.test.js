import assert from "node:assert/strict";
import test from "node:test";
import { buscarLugares } from "../../src/features/viajes/services/geocodingService.ts";

test("la búsqueda global usa la ubicación actual como preferencia sin limitar a Bagua", async () => {
  const fetchOriginal = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (input) => {
    urls.push(new URL(String(input)));
    return {
      ok: true,
      json: async () => ({
        features: [{
          geometry: { coordinates: [-80.1918, 25.7617] },
          properties: { osm_id: 42, name: "Bayfront Park", city: "Miami" },
        }],
      }),
    };
  };

  try {
    const resultados = await buscarLugares("Bayfront Park", {
      latitude: 25.7617,
      longitude: -80.1918,
    });

    assert.equal(resultados.length, 1);
    assert.equal(resultados[0].detalle, "Miami");
    assert.equal(urls[0].searchParams.get("q"), "Bayfront Park");
    assert.equal(urls[0].searchParams.get("lat"), "25.7617");
    assert.equal(urls[0].searchParams.get("lon"), "-80.1918");
    assert.doesNotMatch(urls[0].toString().toLowerCase(), /bagua/);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test("la búsqueda mantiene su alcance global y permite reintentar un 503 sin usar Nominatim", async () => {
  const fetchOriginal = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (input) => {
    urls.push(new URL(String(input)));
    if (urls.length === 1) return { ok: false, status: 503 };
    return {
      ok: true,
      json: async () => ({ features: [{
        geometry: { coordinates: [-80.1918, 25.7617] },
        properties: { osm_id: 7, name: "123 Main Street", city: "Miami" },
      }] }),
    };
  };

  try {
    const ubicacion = { latitude: 25.7617, longitude: -80.1918 };
    await assert.rejects(buscarLugares("123 Main Street", ubicacion), { tipo: "servidor" });
    assert.equal(urls.length, 1);
    const resultados = await buscarLugares("123 Main Street", ubicacion);
    assert.equal(resultados.length, 1);
    assert.match(resultados[0].detalle, /Miami/);
    assert.equal(urls.length, 2);
    assert.equal(urls[1].href, urls[0].href);
    assert.equal(urls[1].hostname, "photon.komoot.io");
    assert.equal(urls[1].searchParams.get("q"), "123 Main Street");
    assert.equal(urls[1].searchParams.get("countrycodes"), null);
    assert.equal(urls[1].searchParams.get("lat"), "25.7617");
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
