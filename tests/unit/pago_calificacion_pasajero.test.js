import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { createStore } from "zustand/vanilla";
import { crearControlCalificacion } from "../../src/features/viajes/utils/calificacionViaje.ts";

const supabase = {};
globalThis.supabaseC204Prueba = supabase;
const hooks = registerHooks({
  resolve(especificador, contexto, siguiente) {
    if (especificador === "@/shared/api/supabase") {
      return { url: "data:text/javascript,export const supabase = globalThis.supabaseC204Prueba;", shortCircuit: true };
    }
    if (especificador === "./pushNotificacionHelper") {
      return { url: "data:text/javascript,export const notificarEventoPush = () => {};", shortCircuit: true };
    }
    if (/\/(?:viaje|viajePasajero|operacionesViajePasajero|pagoViajePasajero|calificacionViaje|pasajero|datosViajeConductor)$/.test(especificador)) {
      return siguiente(especificador + ".ts", contexto);
    }
    return siguiente(especificador, contexto);
  },
});
const { prepararPagoEfectivo, obtenerResumenPago } = await import("../../src/features/viajes/utils/pagoViajePasajero.ts");
const { viajeService } = await import("../../src/features/viajes/services/viajeService.ts");
const { contraofertaService } = await import("../../src/features/viajes/services/contraofertaService.ts");
const { crearEstadoViajePasajero } = await import("../../src/features/viajes/store/estadoViajePasajero.ts");
hooks.deregister();
delete globalThis.supabaseC204Prueba;

const contexto = { viajeId: "viaje-A", autorId: "pasajero-A", receptorId: "conductor-A" };
const entrada = { puntuacion: 4, comentario: "Viaje tranquilo", etiquetas: ["amable"] };
const filaCalificacion = {
  id: "calificacion-A", viaje_id: contexto.viajeId, autor_id: contexto.autorId,
  receptor_id: contexto.receptorId, ...entrada,
};
const viaje = {
  id: contexto.viajeId, pasajero_id: contexto.autorId, conductor_id: contexto.receptorId,
  estado: "aceptado", origen_texto: "Origen", destino_texto: "Destino",
  origen_lat: -5.64, origen_lng: -78.53, destino_lat: -5.65, destino_lng: -78.52,
  tarifa_estimada: 7.30, tarifa_final: null, metodo_pago: "efectivo",
  paga_con: 10.25, vuelto_estimado: 2.95, pago_estado: "pendiente",
  creado_en: "2026-12-07T12:00:00Z",
};

const esperar = () => new Promise(setImmediate);

function diferir() {
  let resolver;
  const promesa = new Promise((resolve) => { resolver = resolve; });
  return { promesa, resolver };
}

function respuesta(data, status = 200, error = null) {
  return { data, status, error };
}

function consulta(resolver) {
  const llamadas = [];
  const cadena = Object.fromEntries(
    ["select", "eq", "in", "order", "limit", "overrideTypes", "single", "maybeSingle", "abortSignal", "retry", "insert"].map(
      (metodo) => [metodo, (...args) => { llamadas.push([metodo, ...args]); return cadena; }],
    ),
  );
  cadena.then = (resolve, reject) => Promise.resolve().then(() => resolver(llamadas)).then(resolve, reject);
  return cadena;
}

function prepararStore(lecturas = {}) {
  const store = createStore(crearEstadoViajePasajero({
    obtenerViajeActivoPasajero: async () => null,
    obtenerViajePasajero: async () => null,
    obtenerHistorialPasajero: async () => [],
    ...lecturas,
  }));
  store.getState().cambiarCuenta(contexto.autorId);
  return store;
}

function prepararControl(operaciones = {}, vigente = () => true) {
  const control = crearControlCalificacion(contexto, {
    obtenerCalificacion: async () => null,
    registrarCalificacion: async () => ({ tipo: "registrada", calificacion: { id: filaCalificacion.id, puntuacion: 4 } }),
    ...operaciones,
  }, vigente);
  control.iniciar();
  return control;
}

test("C2-04 permite efectivo sin monto y nunca aplica vuelto a Yape o Plin", () => {
  assert.deepEqual(prepararPagoEfectivo("efectivo", " ", 7), { tipo: "sinMonto" });
  for (const metodo of ["yape", "plin"]) {
    assert.deepEqual(prepararPagoEfectivo(metodo, "1001", 7), { tipo: "sinMonto" });
    assert.equal(obtenerResumenPago({ ...viaje, metodo_pago: metodo }).pagaCon, null);
    assert.equal(obtenerResumenPago({ ...viaje, metodo_pago: metodo }).vuelto, null);
  }
});

test("C2-04 calcula efectivo exacto y vuelto con punto o coma decimal", () => {
  assert.deepEqual(prepararPagoEfectivo("efectivo", " 7,30 ", 7.3), { tipo: "valido", pagaCon: 7.3, vuelto: 0 });
  assert.deepEqual(prepararPagoEfectivo("efectivo", "10.25", 7.3), { tipo: "valido", pagaCon: 10.25, vuelto: 2.95 });
  assert.deepEqual(prepararPagoEfectivo("efectivo", "100", 7.3), { tipo: "valido", pagaCon: 100, vuelto: 92.7 });
  assert.equal(prepararPagoEfectivo("efectivo", " 7.29 ", 7.3).tipo, "invalido");
  assert.equal(prepararPagoEfectivo("efectivo", "10", undefined).tipo, "sinTarifa");
});

test("C2-04 rechaza valores no positivos, no numéricos y fuera del límite", () => {
  for (const entrada of ["-10", "0", "soles", "1e1", "Infinity", "10.255", "1,000.50", "100.01"]) {
    assert.equal(prepararPagoEfectivo("efectivo", entrada, 7).tipo, "invalido", entrada);
  }
});

test("C2-04 limpia el monto del borrador al cambiar de método, repetir viaje o cerrar la cuenta", async () => {
  const store = prepararStore();
  await store.getState().recuperarViajeActivo();
  const { versionCuenta } = store.getState();
  store.getState().setPagaConBorrador("10", versionCuenta);
  store.getState().setMetodoPago("yape");
  assert.equal(store.getState().pagaConBorrador, "");

  store.getState().setMetodoPago("efectivo");
  store.getState().setPagaConBorrador("11", versionCuenta);
  const desbloquear = store.getState().bloquearOperacion({ tipo: "solicitud" }, versionCuenta);
  store.getState().setPagaConBorrador("12", versionCuenta);
  assert.equal(store.getState().pagaConBorrador, "11");
  desbloquear();

  store.getState().prepararRepeticion({ id: "histórico" }, versionCuenta);
  assert.equal(store.getState().pagaConBorrador, "");
  store.getState().setPagaConBorrador("20", versionCuenta);
  store.getState().cambiarCuenta("otra-cuenta");
  await store.getState().recuperarViajeActivo();
  store.getState().setPagaConBorrador("25", versionCuenta);
  assert.equal(store.getState().pagaConBorrador, "");
});

test("C2-09 una preferencia tardía no pisa el efectivo escrito ni el viaje activo", async () => {
  const store = prepararStore();
  await store.getState().recuperarViajeActivo();
  const cuenta = store.getState().versionCuenta;
  store.getState().aplicarMetodoPredeterminado("plin", cuenta);
  assert.equal(store.getState().metodoPago, "plin");
  store.getState().setMetodoPago("efectivo");
  store.getState().setPagaConBorrador("10", cuenta);
  store.getState().aplicarMetodoPredeterminado("yape", cuenta);
  assert.equal(store.getState().metodoPago, "efectivo");
  assert.equal(store.getState().pagaConBorrador, "10");
  store.getState().recibirViajeActivo(viaje, cuenta);
  store.getState().aplicarMetodoPredeterminado("yape", cuenta);
  assert.equal(store.getState().viajeActivo.metodo_pago, "efectivo");
});

test("C2-04 el servicio solo envía el monto en efectivo y mantiene nulo el campo opcional", async () => {
  const recibidos = [];
  supabase.rpc = (nombre, args) => consulta(() => {
    assert.equal(nombre, "solicitar_viaje_con_servicio");
    recibidos.push(args.p_paga_con);
    return respuesta({ success: true, viaje_id: viaje.id });
  });
  for (const [metodoPago, pagaCon] of [["efectivo"], ["efectivo", 10.25], ["yape", 40], ["plin", 40]]) {
    const resultado = await viajeService.crearViaje({ metodoPago, pagaCon });
    assert.equal(resultado.tipo, "registrada");
  }
  assert.deepEqual(recibidos, [null, 10.25, null, null]);
});

test("C2-04 muestra montos del servidor, conserva cero de vuelto y distingue el pago histórico desconocido", () => {
  assert.deepEqual(obtenerResumenPago({
    ...viaje, estado: "finalizado", tarifa_final: 12.5, paga_con: 12.5, vuelto_estimado: 0, pago_estado: "pendiente",
  }), { tarifa: 12.5, tarifaAcordada: true, metodo: "efectivo", pagaCon: 12.5, vuelto: 0, estado: "pendiente" });
  assert.equal(obtenerResumenPago({ ...viaje, estado: "finalizado", pago_estado: "recibido" }).estado, "recibido");
  const historico = obtenerResumenPago({ ...viaje, estado: "finalizado", pago_estado: null, paga_con: null, vuelto_estimado: null });
  assert.equal(historico.estado, null);
  assert.equal(historico.pagaCon, null);
  assert.equal(historico.vuelto, null);
  assert.equal(obtenerResumenPago({ ...viaje, paga_con: Infinity, vuelto_estimado: -1 }).pagaCon, null);
  assert.equal(obtenerResumenPago({ ...viaje, paga_con: Infinity, vuelto_estimado: -1 }).vuelto, null);
});

test("C2-04 el historial recuperado distingue pago pendiente, recibido y desconocido", async () => {
  supabase.from = (tabla) => consulta((llamadas) => {
    assert.equal(tabla, "viajes");
    assert.ok(llamadas.some(([metodo, columna, valor]) => metodo === "eq" && columna === "pasajero_id" && valor === contexto.autorId));
    for (const campo of ["pago_estado", "paga_con", "vuelto_estimado", "metodo_pago", "tarifa_final"]) {
      assert.ok(llamadas[0][1].includes(campo));
    }
    return respuesta(["pendiente", "recibido", null].map((pago_estado, i) => ({
      ...viaje, id: `histórico-${i}`, estado: "finalizado", pago_estado,
    })));
  });
  const historial = await viajeService.obtenerHistorialPasajero(contexto.autorId);
  assert.deepEqual(historial.map((fila) => fila.pago.estado), ["pendiente", "recibido", null]);
  assert.deepEqual(historial.map((fila) => fila.pago.pagaCon), [10.25, 10.25, 10.25]);
});

test("C2-04 conserva el último pago del mismo viaje ante error y descarta una respuesta de otra cuenta", async () => {
  let fallar = true;
  const pendiente = diferir();
  const finalizado = { ...viaje, estado: "finalizado" };
  const store = prepararStore({
    obtenerViajePasajero: async () => {
      if (fallar) throw Error("sin conexión");
      return pendiente.promesa;
    },
  });
  const { versionCuenta } = store.getState();
  assert.equal(store.getState().recibirViajeActivo(finalizado, versionCuenta), true);
  await store.getState().conciliarViajeActivo(viaje.id, versionCuenta);
  assert.equal(store.getState().recuperacion, "error");
  assert.equal(obtenerResumenPago(store.getState().viajeActivo).estado, "pendiente");

  fallar = false;
  const actualizando = store.getState().conciliarViajeActivo(viaje.id, versionCuenta);
  await esperar();
  store.getState().cambiarCuenta("otra-cuenta");
  pendiente.resolver({ ...finalizado, pago_estado: "recibido" });
  await actualizando;
  assert.equal(store.getState().viajeActivo, null);
});

test("C2-04 bloquea doble envío y omisión mientras se registra y solo permite salir una vez", async () => {
  const pendiente = diferir();
  let envios = 0;
  const control = prepararControl({ registrarCalificacion: async () => { envios++; return pendiente.promesa; } });
  await esperar();
  control.editar(() => entrada);
  const enviando = control.enviar();
  await control.enviar();
  const salidas = [];
  control.salir((puntos) => salidas.push(puntos));
  assert.equal(control.obtenerVista().estado.tipo, "enviando");
  assert.equal(envios, 1);
  assert.deepEqual(salidas, []);
  pendiente.resolver({ tipo: "registrada", calificacion: { id: filaCalificacion.id, puntuacion: entrada.puntuacion } });
  await enviando;
  assert.equal(control.obtenerVista().estado.tipo, "registrada");
  control.salir((puntos) => salidas.push(puntos));
  control.salir((puntos) => salidas.push(puntos));
  await control.enviar();
  assert.deepEqual(salidas, [4]);
  assert.equal(envios, 1);
});

test("C2-04 tras un rechazo mantiene los datos para un reintento manual con las mismas estrellas y comentario", async () => {
  const intentos = [];
  const control = prepararControl({ registrarCalificacion: async (_ctx, borrador) => {
    intentos.push(borrador);
    return intentos.length === 1 ? { tipo: "rechazada" } :
      { tipo: "registrada", calificacion: { id: filaCalificacion.id, puntuacion: borrador.puntuacion } };
  } });
  await esperar();
  control.editar(() => entrada);
  await control.enviar();
  assert.equal(control.obtenerVista().estado.tipo, "rechazada");
  assert.equal(intentos.length, 1);
  assert.deepEqual(control.obtenerVista().borrador, entrada);
  await control.enviar();
  assert.deepEqual(intentos, [entrada, entrada]);
  assert.equal(control.obtenerVista().estado.tipo, "registrada");
});

test("C2-04 omitir primero impide registrar una calificación", async () => {
  let escrituras = 0;
  const control = prepararControl({ registrarCalificacion: async () => { escrituras++; return { tipo: "rechazada" }; } });
  await esperar();
  control.editar(() => entrada);
  const salidas = [];
  control.salir((puntuacion) => salidas.push(puntuacion));
  await control.enviar();
  assert.deepEqual(salidas, [undefined]);
  assert.equal(escrituras, 0);
});

test("C2-04 una calificación previa se muestra con su puntuación y evita un nuevo registro", async () => {
  let escrituras = 0;
  const registrada = { id: "previa", puntuacion: 2 };
  const control = prepararControl({
    obtenerCalificacion: async () => registrada,
    registrarCalificacion: async () => { escrituras++; return { tipo: "rechazada" }; },
  });
  await esperar();
  control.editar(() => entrada);
  await control.enviar();
  assert.deepEqual(control.obtenerVista().estado, { tipo: "existente", calificacion: registrada });
  assert.equal(escrituras, 0);
});

test("C2-04 verifica el resultado incierto y habilita otro intento solo después de una lectura válida", async () => {
  let consultas = 0;
  let escrituras = 0;
  const control = prepararControl({
    obtenerCalificacion: async () => {
      consultas++;
      if (consultas === 2) throw Error("sin conexión");
      return null;
    },
    registrarCalificacion: async () => { escrituras++; return { tipo: "incierta" }; },
  });
  await esperar();
  control.editar(() => entrada);
  await control.enviar();
  assert.equal(control.obtenerVista().estado.tipo, "incierta");
  assert.deepEqual(control.obtenerVista().borrador, entrada);
  await control.enviar();
  assert.equal(escrituras, 1);
  await control.verificar();
  assert.equal(control.obtenerVista().estado.tipo, "sinRegistro");
  assert.equal(escrituras, 1);
});

test("C2-04 un conflicto solo muestra la fila verificada y no agradece el intento rechazado", async () => {
  let consultas = 0;
  const previa = { id: "existente", puntuacion: 1 };
  const control = prepararControl({
    obtenerCalificacion: async () => ++consultas > 1 ? previa : null,
    registrarCalificacion: async () => ({ tipo: "conflicto" }),
  });
  await esperar();
  control.editar(() => entrada);
  await control.enviar();
  assert.deepEqual(control.obtenerVista().estado, { tipo: "existente", calificacion: previa });
});

test("C2-04 descarta confirmaciones tardías si cambian la cuenta o el viaje", async () => {
  for (const cambiado of [{ autorId: "otro" }, { viajeId: "otro" }]) {
    let actual = contexto;
    const pendiente = diferir();
    const control = prepararControl({ registrarCalificacion: () => pendiente.promesa },
      () => actual.autorId === contexto.autorId && actual.viajeId === contexto.viajeId);
    await esperar();
    control.editar(() => entrada);
    const enviando = control.enviar();
    actual = { ...contexto, ...cambiado };
    pendiente.resolver({ tipo: "registrada", calificacion: { id: filaCalificacion.id, puntuacion: entrada.puntuacion } });
    await enviando;
    assert.notEqual(control.obtenerVista().estado.tipo, "registrada");
  }
});

test("C2-04 el servicio confirma únicamente respuestas de la escritura y consulta por viaje y autor", async () => {
  let fila = respuesta(filaCalificacion, 201);
  const peticiones = [];
  supabase.from = (tabla) => consulta((llamadas) => {
    assert.equal(tabla, "calificaciones");
    peticiones.push(llamadas);
    return fila;
  });

  assert.equal((await viajeService.registrarCalificacion(contexto, entrada)).tipo, "registrada");
  assert.ok(peticiones[0].some(([metodo, valor]) => metodo === "retry" && valor === false));
  fila = respuesta({ ...filaCalificacion, comentario: "Otro" }, 201);
  assert.equal((await viajeService.registrarCalificacion(contexto, entrada)).tipo, "incierta");
  fila = respuesta(null, 409, { code: "23505", message: "duplicada" });
  assert.equal((await viajeService.registrarCalificacion(contexto, entrada)).tipo, "conflicto");
  fila = respuesta(null, 403, { code: "42501", message: "rechazada" });
  assert.equal((await viajeService.registrarCalificacion(contexto, entrada)).tipo, "rechazada");
  fila = respuesta(null, 406, { code: "PGRST116", message: "lectura sin fila" });
  assert.equal((await viajeService.registrarCalificacion(contexto, entrada)).tipo, "incierta");
  fila = respuesta(null, 503, { message: "sin conexión" });
  assert.equal((await viajeService.registrarCalificacion(contexto, entrada)).tipo, "incierta");

  fila = respuesta(filaCalificacion);
  assert.deepEqual(await viajeService.obtenerCalificacion(contexto), { id: filaCalificacion.id, puntuacion: 4 });
  assert.deepEqual(peticiones.at(-1).filter(([metodo]) => metodo === "eq"), [
    ["eq", "viaje_id", contexto.viajeId], ["eq", "autor_id", contexto.autorId],
  ]);
  fila = respuesta({ ...filaCalificacion, receptor_id: "otro" });
  await assert.rejects(viajeService.obtenerCalificacion(contexto), /no corresponde/);
  fila = respuesta(null, 500);
  await assert.rejects(viajeService.obtenerCalificacion(contexto), /verificar/);
  fila = respuesta(null);
  assert.equal(await viajeService.obtenerCalificacion(contexto), null);
});

test("C2-04 contrato cruzado con respuestas controladas: cotizar, solicitar, acordar, cobrar y calificar", async () => {
  let servidor;
  let calificacion;
  const cotizacion = 7.3;
  const monto = 10.25;
  const oferta = { success: true, viaje_id: viaje.id, conductor_id: contexto.receptorId,
    tarifa_final: 11, paga_con: 11, vuelto_estimado: 0, estado: "aceptado" };

  supabase.rpc = (nombre, args) => consulta(() => {
    if (nombre === "cotizar_viaje") return respuesta(cotizacion);
    if (nombre === "solicitar_viaje_con_servicio") {
      assert.equal(args.p_paga_con, monto);
      servidor = { ...viaje, estado: "buscando", conductor_id: null };
      return respuesta({ success: true, viaje_id: viaje.id });
    }
    if (nombre === "seleccionar_oferta_viaje") {
      assert.deepEqual(args, { p_oferta_id: "oferta-controlada" });
      servidor = { ...servidor, ...oferta };
      return respuesta(oferta);
    }
    assert.equal(args.p_viaje_id, viaje.id);
    if (nombre === "finalizar_viaje") {
      servidor = { ...servidor, estado: "finalizado" };
      return respuesta(null, 204);
    }
    if (nombre === "confirmar_pago_viaje") {
      servidor = { ...servidor, pago_estado: "recibido" };
      return respuesta({ success: true, pago_estado: "recibido", ya_confirmado: false });
    }
    throw Error(nombre);
  });
  supabase.from = (tabla) => consulta((llamadas) => {
    if (tabla === "calificaciones") {
      const insert = llamadas.find(([metodo]) => metodo === "insert");
      if (!insert) return respuesta(calificacion ?? null);
      assert.equal(servidor.estado, "finalizado");
      calificacion = { id: filaCalificacion.id, ...insert[1] };
      return respuesta(calificacion, 201);
    }
    assert.equal(tabla, "viajes");
    if (servidor.estado === "finalizado" && llamadas.some(([metodo]) => metodo === "in")) return respuesta(null);
    return respuesta(servidor);
  });

  const store = prepararStore(viajeService);
  const { versionCuenta } = store.getState();
  const ubicaciones = { origenLat: -5.64, origenLng: -78.53, destinoLat: -5.65, destinoLng: -78.52, tipoServicio: "normal" };
  const tarifa = await viajeService.cotizarViaje(ubicaciones);
  const pago = prepararPagoEfectivo("efectivo", "10,25", tarifa);
  assert.equal(pago.tipo, "valido");
  const registrada = await viajeService.crearViaje({ ...ubicaciones, pasajeroId: contexto.autorId,
    origenTexto: viaje.origen_texto, destinoTexto: viaje.destino_texto, metodoPago: "efectivo", pagaCon: pago.pagaCon,
  });
  store.getState().marcarSolicitud(registrada, versionCuenta);
  await store.getState().recuperarViajeActivo();
  assert.equal(obtenerResumenPago(store.getState().viajeActivo).pagaCon, monto);

  assert.equal((await contraofertaService.seleccionarOferta("oferta-controlada")).tipo, "aceptada");
  await store.getState().conciliarViajeActivo(viaje.id, versionCuenta);
  assert.deepEqual(obtenerResumenPago(store.getState().viajeActivo), {
    tarifa: 11, tarifaAcordada: true, metodo: "efectivo", pagaCon: 11, vuelto: 0, estado: "pendiente",
  });
  assert.equal((await viajeService.finalizarViaje(viaje.id)).estado, "finalizado");
  await store.getState().conciliarViajeActivo(viaje.id, versionCuenta);
  assert.equal(store.getState().viajeActivo.estado, "finalizado");
  assert.equal(obtenerResumenPago(store.getState().viajeActivo).estado, "pendiente");
  assert.equal((await viajeService.confirmarPagoViaje(viaje.id)).pago_estado, "recibido");
  await store.getState().conciliarViajeActivo(viaje.id, versionCuenta);
  assert.equal(obtenerResumenPago(store.getState().viajeActivo).estado, "recibido");

  const control = prepararControl(viajeService);
  await esperar();
  control.editar(() => entrada);
  await control.enviar();
  assert.equal(control.obtenerVista().estado.tipo, "registrada");
});

test("C2-04 el timeout de la escritura verifica sin reenviar y descarta una confirmación tardía", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const tardia = diferir();
  let escrituras = 0;
  let lecturas = 0;
  supabase.from = (tabla) => consulta((llamadas) => {
    assert.equal(tabla, "calificaciones");
    if (llamadas.some(([metodo]) => metodo === "insert")) {
      escrituras++;
      return tardia.promesa;
    }
    lecturas++;
    return respuesta(null);
  });
  const control = prepararControl(viajeService);
  await esperar();
  control.editar(() => entrada);
  const envio = control.enviar();
  await esperar();
  t.mock.timers.tick(12000);
  await envio;
  assert.equal(control.obtenerVista().estado.tipo, "sinRegistro");
  tardia.resolver(respuesta(filaCalificacion, 201));
  await esperar();
  assert.equal(control.obtenerVista().estado.tipo, "sinRegistro");
  assert.deepEqual(control.obtenerVista().borrador, entrada);
  assert.equal(escrituras, 1);
  assert.equal(lecturas, 2);
});
