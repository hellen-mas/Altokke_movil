import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { createStore } from "zustand/vanilla";
import {
  crearControlNavegacionViaje,
  crearLugarViaje,
  decidirNavegacionPasajero,
  obtenerLugaresViaje,
  rutaPorEstadoViaje,
} from "../../src/features/viajes/utils/viajePasajero.ts";
import {
  leerEstadoConductor,
  opcionesConsultaConductor,
} from "../../src/features/viajes/utils/consultaConductorViaje.ts";

// Node no resuelve los imports relativos sin extensión que Metro usa en este módulo.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith("/estadoViajePasajero.ts") &&
        ["../constants/pasajero", "../utils/viajePasajero"].includes(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});
const { crearEstadoViajePasajero } = await import("../../src/features/viajes/store/estadoViajePasajero.ts");
hooks.deregister();

const destinoHistorico = crearLugarViaje("destino-B", "Destino histórico", -5.6408, -78.5304);
const historico = {
  id: "B", fecha: new Date("2026-11-01"), origen: "Recojo anterior",
  destino: destinoHistorico.nombre, lugarDestino: destinoHistorico, tarifa: 5, estado: "completado",
};

function crearViaje(cambios = {}) {
  return {
    id: "A", pasajero_id: "pasajero-A", conductor_id: "conductor-A",
    aceptado_en: "2026-12-06T12:00:00Z", actualizado_en: "2026-12-06T12:00:00Z",
    estado: "aceptado", origen_texto: "Recojo actual", destino_texto: "Destino actual",
    origen_lat: -5.64, origen_lng: -78.53, destino_lat: -5.65, destino_lng: -78.527,
    distancia_km: 1.8, tipo_servicio: "express", metodo_pago: "efectivo",
    tarifa_estimada: 4.5, tarifa_final: 6, paga_con: 10, vuelto_estimado: 4, pago_estado: "pendiente",
    ...cambios,
  };
}

function promesaDiferida() {
  let resolver;
  const promesa = new Promise((resolve) => { resolver = resolve; });
  return { promesa, resolver };
}

function prepararStore(lecturas = {}) {
  const store = createStore(crearEstadoViajePasajero({
    obtenerViajeActivoPasajero: async () => null,
    obtenerViajePasajero: async () => null,
    obtenerHistorialPasajero: async () => [],
    ...lecturas,
  }));
  store.getState().cambiarCuenta("pasajero-A");
  return store;
}

test("repetir B no cambia el borrador ni el viaje A cuando A está vigente", async () => {
  const viaje = crearViaje();
  const store = prepararStore({ obtenerViajeActivoPasajero: async () => viaje });
  store.getState().setDestino(crearLugarViaje("borrador", "Borrador", -5.62, -78.51));
  const { destino, origen, versionCuenta } = store.getState();
  await store.getState().recuperarViajeActivo();

  assert.equal(store.getState().prepararRepeticion(historico, versionCuenta), null);
  assert.equal(store.getState().destino, destino);
  assert.equal(store.getState().origen, origen);
  assert.deepEqual(store.getState().viajeActivo, viaje);
  assert.equal(rutaPorEstadoViaje(store.getState().viajeActivo.estado), "/viaje-activo");
});

test("solo una ausencia confirmada habilita repetir con las coordenadas reales", async () => {
  let fallo = true;
  const store = prepararStore({
    async obtenerViajeActivoPasajero() {
      if (fallo) throw new Error("Sin conexión");
      return null;
    },
  });
  const { versionCuenta } = store.getState();
  assert.equal(store.getState().prepararRepeticion(historico, versionCuenta), null);
  await store.getState().recuperarViajeActivo();
  assert.equal(store.getState().recuperacion, "error");
  assert.equal(store.getState().prepararRepeticion(historico, versionCuenta), null);

  fallo = false;
  await store.getState().recuperarViajeActivo();
  assert.equal(store.getState().recuperacion, "ausente");
  assert.equal(store.getState().prepararRepeticion(historico, versionCuenta), "origen");
  assert.equal(store.getState().destino, destinoHistorico);
  store.getState().setOrigen(crearLugarViaje("recojo", "Origen confirmado", -5.64, -78.52));
  assert.equal(store.getState().prepararRepeticion(historico, versionCuenta), "confirmar");
  assert.equal(store.getState().prepararRepeticion({ ...historico, lugarDestino: undefined }, versionCuenta), "destino");
  assert.equal(store.getState().destino, null);
  assert.equal(crearLugarViaje("sin-coordenadas", "Destino", null, -78), undefined);
});

test("recupera Express y conserva tarifa acordada, conductor, método, monto y vuelto", async () => {
  const fila = crearViaje();
  const store = prepararStore({ obtenerViajeActivoPasajero: async () => fila });
  await store.getState().recuperarViajeActivo();
  const { viajeActivo, tipoServicio, destino } = store.getState();
  assert.deepEqual(viajeActivo, fila);
  assert.notEqual(viajeActivo.tarifa_estimada, viajeActivo.tarifa_final);
  assert.equal(tipoServicio, "normal");
  assert.equal(destino, null);
  assert.deepEqual(obtenerLugaresViaje(viajeActivo).destino.coordenadas, {
    latitude: fila.destino_lat, longitude: fila.destino_lng,
  });
});

test("recupera Normal y conserva nulos de una transferencia o un viaje antiguo", async () => {
  let fila = crearViaje({
    tipo_servicio: "normal", estado: "buscando", metodo_pago: "yape",
    tarifa_final: null, conductor_id: null, paga_con: null, vuelto_estimado: null,
  });
  const store = prepararStore({ obtenerViajeActivoPasajero: async () => fila });
  await store.getState().recuperarViajeActivo();
  assert.deepEqual(store.getState().viajeActivo, fila);
  fila = { ...fila, tipo_servicio: null, metodo_pago: null, pago_estado: null };
  await store.getState().recuperarViajeActivo();
  assert.equal(store.getState().recuperacion, "existente");
  assert.deepEqual(store.getState().viajeActivo, fila);
});

test("las coordenadas inválidas conservan la referencia en un estado recuperable", async () => {
  let fila = crearViaje({ destino_lat: 91 });
  const store = prepararStore({ obtenerViajeActivoPasajero: async () => fila });
  await store.getState().recuperarViajeActivo();
  assert.equal(store.getState().recuperacion, "error");
  assert.equal(obtenerLugaresViaje(fila), null);
  assert.equal(store.getState().viajeActivo.id, "A");
  assert.equal(store.getState().prepararRepeticion(historico, store.getState().versionCuenta), null);

  fila = crearViaje();
  await store.getState().recuperarViajeActivo();
  assert.equal(store.getState().recuperacion, "existente");
});

test("un error transitorio conserva el último viaje válido de la cuenta", async () => {
  const store = prepararStore({ obtenerViajeActivoPasajero: async () => { throw new Error("Sin red"); } });
  const viaje = crearViaje();
  store.getState().recibirViajeActivo(viaje, store.getState().versionCuenta);
  await store.getState().recuperarViajeActivo();
  assert.equal(store.getState().recuperacion, "error");
  assert.deepEqual(store.getState().viajeActivo, viaje);
});

test("una lectura que no responde deja de bloquear el reintento después del límite", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const demorada = promesaDiferida();
  let diferida = true;
  const store = prepararStore({
    obtenerViajeActivoPasajero: async () => diferida ? demorada.promesa : crearViaje({ estado: "en_viaje" }),
  });
  const leyendo = store.getState().recuperarViajeActivo();
  assert.equal(store.getState().recuperacion, "verificando");
  t.mock.timers.tick(20000);
  assert.equal(await leyendo, false);
  assert.equal(store.getState().recuperacion, "error");
  assert.match(store.getState().errorRecuperacion, /tardó demasiado/);
  diferida = false;
  assert.equal(await store.getState().recuperarViajeActivo(), true);
  demorada.resolver(crearViaje({ estado: "buscando" }));
  await new Promise(setImmediate);
  assert.equal(store.getState().viajeActivo.estado, "en_viaje");
});

test("resuelve cada estado real y evita saltos antes de confirmar o desde Actividad", () => {
  for (const [estado, destino] of Object.entries({
    buscando: "/buscando-conductor", aceptado: "/viaje-activo", en_camino_origen: "/viaje-activo",
    esperando_pasajero: "/viaje-activo", en_viaje: "/viaje-activo", cancelado_pasajero: "/mapa",
    cancelado_conductor: "/mapa", finalizado: "/calificacion",
  })) {
    assert.equal(rutaPorEstadoViaje(estado), destino);
  }
  const estado = { viaje: crearViaje(), abrirDesdeMapa: true, recuperacion: "existente", hayDestino: true };
  assert.equal(decidirNavegacionPasajero({ ...estado, rutaActual: "/mapa" }), "/viaje-activo");
  assert.equal(decidirNavegacionPasajero({ ...estado, rutaActual: "/buscando-conductor" }), "/viaje-activo");
  assert.equal(decidirNavegacionPasajero({ ...estado, rutaActual: "/viaje-activo" }), null);
  assert.equal(decidirNavegacionPasajero({ ...estado, rutaActual: "/actividad" }), null);
  assert.equal(decidirNavegacionPasajero({ ...estado, rutaActual: "/destino", recuperacion: "verificando" }), null);
  assert.equal(decidirNavegacionPasajero({ ...estado, rutaActual: "/destino", recuperacion: "error" }), null);
  assert.equal(decidirNavegacionPasajero({
    ...estado, rutaActual: "/viaje-activo", viaje: crearViaje({ estado: "buscando", conductor_id: null }),
  }), "/buscando-conductor");
  assert.equal(decidirNavegacionPasajero({
    ...estado, rutaActual: "/calificacion", recuperacion: "ausente", viaje: null,
  }), "/mapa");
  assert.equal(decidirNavegacionPasajero({
    ...estado, rutaActual: "/confirmar-viaje", recuperacion: "ausente", viaje: null, hayDestino: false,
  }), "/destino");
});

test("emite una navegación por ruta observada y luego reevalúa el estado más reciente", () => {
  const controlar = crearControlNavegacionViaje();
  const salidas = [];
  const navegar = (ruta) => salidas.push(ruta);
  assert.equal(controlar(1, "/mapa", "/buscando-conductor", navegar), true);
  assert.equal(controlar(1, "/mapa", "/buscando-conductor", navegar), false);
  assert.equal(controlar(1, "/mapa", "/viaje-activo", navegar), false);
  assert.equal(controlar(1, "/buscando-conductor", "/viaje-activo", navegar), true);
  assert.equal(controlar(1, "/viaje-activo", "/viaje-activo", navegar), false);
  assert.equal(controlar(2, "/mapa", "/viaje-activo", navegar), true);
  assert.deepEqual(salidas, ["/buscando-conductor", "/viaje-activo", "/viaje-activo"]);
});

test("consulta por ID solo después de conocer el viaje y conserva el cierre correcto", async () => {
  let pendiente = crearViaje();
  const ids = [];
  const store = prepararStore({
    obtenerViajeActivoPasajero: async () => pendiente,
    async obtenerViajePasajero(usuarioId, viajeId) {
      ids.push([usuarioId, viajeId]);
      return crearViaje({ estado: "finalizado" });
    },
    obtenerHistorialPasajero: async () => [historico],
  });
  await store.getState().recuperarViajeActivo();
  pendiente = null;
  await store.getState().recuperarViajeActivo();
  await store.getState().recargarHistorial();
  assert.deepEqual(ids, [["pasajero-A", "A"]]);
  assert.equal(store.getState().viajeActivo.estado, "finalizado");
  store.getState().setOrigen(destinoHistorico);
  store.getState().setDestino(destinoHistorico);
  store.getState().setMetodoPago("yape");
  store.getState().limpiarViaje("B", store.getState().versionCuenta);
  assert.equal(store.getState().viajeActivo.id, "A");
  store.getState().limpiarViaje("A", store.getState().versionCuenta);
  await store.getState().recuperarViajeActivo();
  assert.equal(ids.length, 1);
  assert.equal(store.getState().recuperacion, "ausente");
  assert.deepEqual(store.getState().historial, [historico]);
  assert.notEqual(store.getState().origen, destinoHistorico);
  assert.equal(store.getState().destino, null);
  assert.equal(store.getState().metodoPago, "yape");
});

test("un finalizado desconocido no abre calificación al arrancar", async () => {
  const store = prepararStore({
    obtenerViajeActivoPasajero: async () => crearViaje({ estado: "finalizado" }),
  });
  await store.getState().recuperarViajeActivo();
  assert.equal(store.getState().recuperacion, "error");
  assert.equal(store.getState().viajeActivo, null);
});

test("la respuesta tardía de creación no reemplaza el estado ya recuperado del mismo viaje", async () => {
  const store = prepararStore({ obtenerViajeActivoPasajero: async () => crearViaje({ estado: "en_viaje" }) });
  await store.getState().recuperarViajeActivo();
  const { versionCuenta } = store.getState();
  assert.equal(store.getState().recibirViajeActivo(crearViaje({ estado: "buscando" }), versionCuenta), false);
  assert.equal(store.getState().viajeActivo.estado, "en_viaje");
});

test("logout cancela una consulta en vuelo aunque su transporte responda tarde", async () => {
  const anterior = promesaDiferida();
  let signal;
  const store = prepararStore({
    obtenerViajeActivoPasajero(_usuario, abortSignal) { signal = abortSignal; return anterior.promesa; },
  });
  const consulta = store.getState().recuperarViajeActivo();
  const { versionCuenta } = store.getState();
  store.getState().cambiarCuenta(null);
  assert.equal(signal.aborted, true);
  assert.equal(await consulta, false);
  anterior.resolver(crearViaje());
  assert.equal(store.getState().recibirViajeActivo(crearViaje(), versionCuenta), false);
  assert.equal(store.getState().viajeActivo, null);
  assert.equal(store.getState().recuperacion, "verificando");
});

test("una cuenta nueva descarta el historial y GPS de la anterior, incluidas sus respuestas tardías", async () => {
  const anterior = promesaDiferida();
  const viajeAnterior = promesaDiferida();
  const store = prepararStore({
    obtenerHistorialPasajero: (usuario) => usuario === "pasajero-A" ? anterior.promesa : Promise.resolve([]),
    obtenerViajeActivoPasajero: async (usuario) => usuario === "pasajero-A"
      ? viajeAnterior.promesa : crearViaje({ id: "B", pasajero_id: usuario }),
  });
  const historial = store.getState().recargarHistorial();
  const viajeViejo = store.getState().recuperarViajeActivo();
  const { versionCuenta } = store.getState();
  store.getState().setUbicacionActual({ latitude: -5, longitude: -78 });
  store.getState().setDestino(destinoHistorico);
  store.getState().cambiarCuenta("pasajero-B");
  await store.getState().recuperarViajeActivo();
  await store.getState().recargarHistorial();
  anterior.resolver([historico]);
  viajeAnterior.resolver(crearViaje());
  await historial;

  assert.equal(await viajeViejo, false);
  assert.equal(store.getState().viajeActivo.id, "B");
  assert.equal(store.getState().ubicacionActual, null);
  assert.equal(store.getState().destino, null);
  assert.deepEqual(store.getState().historial, []);
  assert.equal(store.getState().prepararRepeticion(historico, versionCuenta), null);
});

test("el alta del canal y los eventos durante un SELECT pendiente provocan una sola relectura", async () => {
  const anterior = promesaDiferida();
  const vigente = promesaDiferida();
  let cantidad = 0;
  const store = prepararStore({
    obtenerViajeActivoPasajero: () => ++cantidad === 1 ? anterior.promesa : vigente.promesa,
  });
  const { versionCuenta } = store.getState();
  store.getState().recibirViajeActivo(crearViaje(), versionCuenta);
  const verificando = store.getState().recuperarViajeActivo();
  store.getState().conciliarViajeActivo("A", versionCuenta);
  store.getState().conciliarViajeActivo("A", versionCuenta, { conductor_id: "conductor-B", aceptado_en: "12:05" });
  assert.equal(cantidad, 1);
  assert.equal(store.getState().asignacionPorVerificar, true);
  anterior.resolver(crearViaje({ estado: "buscando" }));
  await new Promise(setImmediate);
  assert.equal(cantidad, 2);
  assert.equal(store.getState().viajeActivo.estado, "aceptado");
  vigente.resolver(crearViaje({ conductor_id: "conductor-B", aceptado_en: "12:05", estado: "en_camino_origen" }));
  assert.equal(await verificando, true);
  assert.equal(store.getState().viajeActivo.conductor_id, "conductor-B");
  assert.equal(store.getState().asignacionPorVerificar, false);
});

test("una lectura nueva invalida la anterior y un evento viejo no revierte el estado recuperado", async () => {
  let pendiente = promesaDiferida();
  const store = prepararStore({ obtenerViajeActivoPasajero: () => pendiente.promesa });
  const primera = store.getState().recuperarViajeActivo();
  const diferida = pendiente;
  pendiente = promesaDiferida();
  const segunda = store.getState().recuperarViajeActivo();
  pendiente.resolver(crearViaje({ estado: "en_viaje" }));
  assert.equal(await primera, false);
  assert.equal(await segunda, true);
  diferida.resolver(null);

  pendiente = promesaDiferida();
  const tercera = store.getState().recuperarViajeActivo();
  store.getState().conciliarViajeActivo("A", store.getState().versionCuenta, { conductor_id: null, aceptado_en: null });
  pendiente.resolver(crearViaje({ estado: "en_viaje" }));
  assert.equal(await tercera, true);
  assert.equal(store.getState().viajeActivo.estado, "en_viaje");
  assert.equal(store.getState().asignacionPorVerificar, false);
});

test("un cierre anterior no puede escribir historial para otro viaje o cuenta", async () => {
  const store = prepararStore();
  const { versionCuenta } = store.getState();
  store.getState().recibirViajeActivo(crearViaje({ estado: "finalizado" }), versionCuenta);
  store.getState().registrarViaje("otro", versionCuenta, historico);
  store.getState().registrarViaje("A", versionCuenta - 1, historico);
  assert.deepEqual(store.getState().historial, []);
  store.getState().registrarViaje("A", versionCuenta, historico);
  assert.equal(store.getState().historial[0].id, "A");
});

function filaConductor(nombre) {
  return {
    nombre, apellidos: "Prueba", telefono: null, foto_url: null, calificacion: null,
    viajes_completados: 0, placa: "ABC", marca: null, modelo: null, color: null,
    lat_actual: -5.64, lng_actual: -78.53,
  };
}

test("el cambio A → B aísla también el error y la respuesta tardía de A", async (t) => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  t.after(() => client.clear());
  const A = { versionCuenta: 1, viajeId: "A", conductorId: "conductor-A", aceptadoEn: "12:00" };
  const B = { ...A, conductorId: "conductor-B", aceptadoEn: "12:05" };
  const asignacionA = async () => ({ conductor_id: A.conductorId, aceptado_en: A.aceptadoEn });
  const asignacionB = async () => ({ conductor_id: B.conductorId, aceptado_en: B.aceptadoEn });
  const sinDesfase = () => assert.fail("La ficha debería corresponder a la asignación");
  const anterior = promesaDiferida();
  let signalA;
  const opcionesA = opcionesConsultaConductor(A, async (_viaje, signal) => {
    signalA = signal;
    return anterior.promesa;
  }, asignacionA, sinDesfase);
  await client.fetchQuery(opcionesConsultaConductor(A, async () => filaConductor("A"), asignacionA, sinDesfase));
  const observador = new QueryObserver(client, opcionesA);
  const salir = observador.subscribe(() => {});
  t.after(salir);
  assert.equal(leerEstadoConductor(A, observador.getCurrentResult()).conductor.nombre, "A Prueba");

  let falloB = true;
  const opcionesB = opcionesConsultaConductor(B, async () => {
    if (falloB) throw new Error("Lectura de B fallida");
    return filaConductor("B");
  }, asignacionB, sinDesfase);
  observador.setOptions(opcionesB);
  assert.deepEqual(leerEstadoConductor(B, observador.getCurrentResult()), { estado: "cargando", conductor: null });
  assert.equal(signalA.aborted, true);
  await assert.rejects(client.fetchQuery(opcionesB), /Lectura de B fallida/);
  anterior.resolver(filaConductor("A tardío"));
  await new Promise(setImmediate);
  assert.deepEqual(leerEstadoConductor(B, observador.getCurrentResult()), { estado: "error", conductor: null });

  falloB = false;
  await observador.refetch();
  const estado = leerEstadoConductor(B, observador.getCurrentResult());
  assert.equal(estado.estado, "disponible");
  assert.equal(estado.conductor.nombre, "B Prueba");
  assert.equal(estado.conductor.telefono, null);
  assert.equal(estado.conductor.vehiculo, undefined);
  assert.deepEqual(leerEstadoConductor(null, observador.getCurrentResult()), { estado: "ausente", conductor: null });
  assert.deepEqual(leerEstadoConductor(B, { status: "success", data: null }), { estado: "ausente", conductor: null });
});

test("una ficha de B recibida bajo la clave de A se descarta antes de publicarse", async () => {
  const asignacion = { versionCuenta: 1, viajeId: "viaje", conductorId: "A", aceptadoEn: "12:00" };
  const observada = { conductor_id: "B", aceptado_en: "12:05" };
  const pasos = [];
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  try {
    const opciones = opcionesConsultaConductor(
      asignacion,
      async () => { pasos.push("ficha"); return filaConductor("B"); },
      async () => { pasos.push("validación"); return observada; },
      (esperada, real) => { pasos.push([esperada, real]); },
    );
    assert.equal(await client.fetchQuery(opciones), null);
    assert.equal(client.getQueryData(opciones.queryKey), null);
    assert.deepEqual(pasos, ["ficha", "validación", [asignacion, observada]]);
  } finally {
    client.clear();
  }
});
