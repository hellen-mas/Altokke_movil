import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const supabase = {};
const avisos = [];
globalThis.contraofertaPrueba = { supabase, avisos };
const hooks = registerHooks({
  resolve(especificador, contexto, siguiente) {
    if (especificador === "@/shared/api/supabase") {
      return { url: "data:text/javascript,export const supabase = globalThis.contraofertaPrueba.supabase;", shortCircuit: true };
    }
    if (especificador === "./pushNotificacionHelper") {
      return { url: "data:text/javascript,const avisos = globalThis.contraofertaPrueba.avisos;export const notificarEventoPush = aviso => avisos.push(aviso);", shortCircuit: true };
    }
    if (especificador.endsWith("/operacionesViajePasajero")) {
      return siguiente(especificador + ".ts", contexto);
    }
    return siguiente(especificador, contexto);
  },
});
const { contraofertaService } = await import("../../src/features/viajes/services/contraofertaService.ts");
hooks.deregister();
delete globalThis.contraofertaPrueba;

const viajeId = "10000000-0000-4000-8000-000000000001";
const ofertaId = "20000000-0000-4000-8000-000000000001";
const fecha = "2026-12-06T12:00:00Z";

test("C2-03 solo confirma y notifica una contraoferta con respuesta válida del RPC", async () => {
  const input = { viajeId, tarifaOfertada: 7, tiempoLlegadaMin: 3 };
  const respuesta = { success: true, oferta_id: ofertaId, viaje_id: viajeId, tarifa: 7, expira_en: fecha };
  let datos;
  supabase.rpc = async (rpc, args) => {
    assert.equal(rpc, "crear_contraoferta");
    assert.deepEqual(args, { p_viaje_id: viajeId, p_tarifa: 7, p_tiempo_llegada_min: 3 });
    return { data: datos, error: null };
  };
  for (const invalida of [
    null, {}, { ...respuesta, success: false }, { ...respuesta, oferta_id: "" },
    { ...respuesta, viaje_id: ofertaId }, { ...respuesta, expira_en: "" },
  ]) {
    datos = invalida;
    assert.equal((await contraofertaService.crearContraoferta(input)).success, false);
  }
  assert.deepEqual(avisos, []);
  datos = respuesta;
  assert.deepEqual(await contraofertaService.crearContraoferta(input), { success: true, oferta_id: ofertaId });
  assert.equal(avisos.length, 1);
  assert.deepEqual(avisos[0].datosExtra, { tarifa: 7 });
});

test("C2-03 valida las ofertas pendientes y propaga el error para preservar la lista anterior de C2-02", async () => {
  const valida = {
    id: ofertaId, viaje_id: viajeId, conductor_id: "30000000-0000-4000-8000-000000000001",
    tarifa_ofertada: 7, tiempo_llegada_min: 3, estado: "pendiente",
    expira_en: fecha, creado_en: fecha, actualizado_en: fecha,
  };
  let respuesta;
  const consulta = { select: () => consulta, eq: () => consulta, gt: () => consulta, order: () => consulta,
    abortSignal: async () => respuesta };
  supabase.from = () => consulta;
  const signal = new AbortController().signal;
  respuesta = { data: [valida], error: null };
  assert.deepEqual(await contraofertaService.obtenerOfertasViaje(viajeId, signal), [valida]);
  respuesta = { data: [], error: null };
  assert.deepEqual(await contraofertaService.obtenerOfertasViaje(viajeId, signal), []);
  for (const data of [null, [{ ...valida, estado: "aceptada" }], [{ ...valida, tarifa_ofertada: "7" }]]) {
    respuesta = { data, error: null };
    await assert.rejects(contraofertaService.obtenerOfertasViaje(viajeId, signal), /inválida/);
  }
  const error = new Error("conexión");
  respuesta = { data: null, error };
  await assert.rejects(contraofertaService.obtenerOfertasViaje(viajeId, signal), (observado) => observado === error);
});
