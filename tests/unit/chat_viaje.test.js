import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { RealtimeClient } from "@supabase/supabase-js";
import { asignacionChat, interpretarEnvioChat, leerMensajeChat } from "../../src/features/viajes/utils/chatViaje.ts";

const supabase = {};
globalThis.supabaseChatPrueba = supabase;
const modulos = {
  "@/shared/api/supabase": "data:text/javascript,export const supabase = globalThis.supabaseChatPrueba;",
  "./pushNotificacionHelper": "data:text/javascript,export const notificarEventoPush = () => {};",
};
const hooks = registerHooks({
  resolve(especificador, contexto, siguiente) {
    if (especificador in modulos) return { url: modulos[especificador], shortCircuit: true };
    if (/\/(?:chatViaje|operacionesViajePasajero)$/.test(especificador)) {
      return siguiente(especificador + ".ts", contexto);
    }
    return siguiente(especificador, contexto);
  },
});
const { crearConversacionChat } = await import("../../src/features/viajes/utils/conversacionChat.ts");
const { comunicacionViajeService } = await import("../../src/features/viajes/services/comunicacionViajeService.ts");
hooks.deregister();
delete globalThis.supabaseChatPrueba;

const pasajero = "10000000-0000-4000-8000-000000000001";
const conductor = "10000000-0000-4000-8000-000000000002";
const conductorB = "10000000-0000-4000-8000-000000000003";
const viajeA = "20000000-0000-4000-8000-000000000001";
const viajeB = "20000000-0000-4000-8000-000000000002";
const aceptadoEn = "2026-12-06T12:00:00Z";
const contexto = { viajeId: viajeA, usuarioId: pasajero, rol: "pasajero", interlocutorId: conductor, aceptadoEn };
const asignacion = { interlocutorId: conductor, aceptadoEn };
const viaje = {
  id: viajeA, pasajero_id: pasajero, conductor_id: conductor, estado: "aceptado", aceptado_en: aceptadoEn,
};

function mensaje(n, cambios = {}) {
  return {
    id: `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    viaje_id: viajeA, remitente_id: conductor, contenido: `Mensaje ${n}`,
    tipo: "texto", audio_url: null, duracion_segundos: null, leido: false, creado_en: "2026-12-06T12:01:00Z",
    ...cambios,
  };
}

function diferir() {
  let resolver;
  const promesa = new Promise((resolve) => { resolver = resolve; });
  return { promesa, resolver };
}

const esperar = () => new Promise(setImmediate);

function preparar({ cambios = {}, cuenta = () => true, contextoChat = contexto } = {}) {
  const canales = [];
  const avisos = [];
  const servicio = {
    verificarViaje: async () => viaje,
    obtenerMensajesViaje: async () => [],
    marcarComoLeidos: async (_viaje, _remitente, ids) => ids,
    enviarMensaje: async () => ({ tipo: "rechazado" }),
    notificarMensaje: (fila, destino) => avisos.push([fila, destino]),
    suscribirMensajes: (_contexto, recibir, cambiarViaje, conectar, datoInvalido) => {
      const canal = { recibir, cambiarViaje, conectar, datoInvalido, retiros: 0 };
      canales.push(canal);
      return () => { canal.retiros++; };
    },
    ...cambios,
  };
  const chat = crearConversacionChat(contextoChat, servicio, cuenta, (fila) => avisos.push(fila));
  chat.montar();
  chat.abrir();
  return { chat, canales, avisos };
}

test("C2-03 abre solo para los participantes asignados y los estados de chat del contrato", () => {
  for (const estado of ["aceptado", "en_camino_origen", "esperando_pasajero", "en_viaje"]) {
    assert.deepEqual(asignacionChat({ ...viaje, estado }, contexto), asignacion);
    assert.deepEqual(asignacionChat({ ...viaje, estado }, {
      viajeId: viajeA, usuarioId: conductor, rol: "conductor",
    }), { interlocutorId: pasajero, aceptadoEn });
  }
  for (const estado of ["buscando", "finalizado", "cancelado_conductor", "cancelado_pasajero"]) {
    assert.equal(asignacionChat({ ...viaje, estado }, contexto), null);
  }
  assert.equal(asignacionChat({ ...viaje, conductor_id: null }, contexto), null);
  assert.equal(asignacionChat({ ...viaje, aceptado_en: null }, contexto), null);
  assert.equal(asignacionChat({ ...viaje, conductor_id: conductorB }, contexto), null);
  assert.equal(asignacionChat(viaje, { ...contexto, usuarioId: conductorB }), null);
  assert.equal(asignacionChat({ ...viaje, aceptado_en: "2026-12-06 12:00:00+00" }, contexto)?.interlocutorId, conductor);
});

test("C2-03 distingue carga, fallo inicial y conversación vacía tras reintentar", async () => {
  let fallo = true;
  const { chat } = preparar({ cambios: {
    obtenerMensajesViaje: async () => {
      if (fallo) throw Error("sin conexión");
      return [];
    },
  } });
  assert.equal(chat.obtenerEstado().cargando, true);
  await esperar();
  assert.equal(chat.obtenerEstado().errorCarga, true);
  assert.equal(chat.obtenerEstado().cargando, false);
  fallo = false;
  await chat.recargar();
  assert.deepEqual(chat.obtenerEstado().mensajes, []);
  assert.equal(chat.obtenerEstado().errorCarga, false);
  chat.desmontar();
});

test("C2-03 conserva el historial válido y descarta una lectura anterior que termina tarde", async () => {
  const anterior = diferir();
  const inicial = mensaje(1, { leido: true });
  let intento = 0;
  const { chat } = preparar({ cambios: {
    obtenerMensajesViaje: async () => {
      intento++;
      if (intento === 1) return [inicial];
      if (intento === 2) return anterior.promesa;
      throw Error("red");
    },
  } });
  await esperar();
  const atrasada = chat.recargar();
  await esperar();
  await chat.recargar();
  anterior.resolver([mensaje(2)]);
  await atrasada;
  assert.deepEqual(chat.obtenerEstado().mensajes, [inicial]);
  assert.equal(chat.obtenerEstado().errorCarga, true);
  chat.desmontar();
});

test("C2-03 descarta una lectura de viaje A cuando su montaje termina y se abre B", async () => {
  const pendiente = diferir();
  let signal;
  const a = preparar({ cambios: {
    obtenerMensajesViaje: async (_ctx, _asignacion, señal) => { signal = señal; return pendiente.promesa; },
  } });
  await esperar();
  a.chat.desmontar();
  assert.equal(signal.aborted, true);
  const filaB = mensaje(2, { viaje_id: viajeB, leido: true });
  const b = preparar({ contextoChat: { ...contexto, viajeId: viajeB }, cambios: {
    verificarViaje: async () => ({ ...viaje, id: viajeB }),
    obtenerMensajesViaje: async () => [filaB],
  } });
  pendiente.resolver([mensaje(1)]);
  await esperar();
  assert.equal(a.canales[0].retiros, 1);
  assert.deepEqual(a.chat.obtenerEstado().mensajes, []);
  assert.deepEqual(b.chat.obtenerEstado().mensajes, [filaB]);
  b.chat.desmontar();
});

test("C2-03 descarta lecturas y eventos si cambia la cuenta durante una consulta", async () => {
  let usuarioActual = pasajero;
  const pendiente = diferir();
  const { chat, canales } = preparar({
    cuenta: () => usuarioActual === pasajero,
    cambios: { obtenerMensajesViaje: async () => pendiente.promesa },
  });
  await esperar();
  usuarioActual = conductorB;
  chat.invalidar();
  canales[0].recibir(mensaje(2), true);
  pendiente.resolver([mensaje(1)]);
  await esperar();
  assert.deepEqual(chat.obtenerEstado().mensajes, []);
  assert.equal(chat.obtenerEstado().habilitado, false);
  assert.equal(canales[0].retiros, 1);
  chat.desmontar();
});

test("C2-03 concilia Realtime e historial y limita el cliente a la asignación actual", async () => {
  const lectura = diferir();
  const autorizacion = diferir();
  const { chat, canales, avisos } = preparar({ cambios: {
    verificarViaje: async () => autorizacion.promesa,
    obtenerMensajesViaje: async () => lectura.promesa,
  } });
  const primero = mensaje(1, { leido: true });
  canales[0].recibir(primero, true);
  autorizacion.resolver(viaje);
  await esperar();
  const segundo = mensaje(2, { leido: true });
  canales[0].recibir(segundo, true);
  canales[0].recibir(segundo, true);
  lectura.resolver([
    mensaje(1), mensaje(3, { remitente_id: conductorB }),
    mensaje(4, { remitente_id: pasajero, creado_en: "2026-12-06T11:59:59Z" }),
    mensaje(5, { viaje_id: viajeB }),
  ]);
  await esperar();
  assert.deepEqual(chat.obtenerEstado().mensajes, [primero, segundo]);
  assert.deepEqual(avisos, [segundo]);
  chat.desmontar();
});

test("C2-03 reconsulta al suscribirse y reconectar una vez por transición", async () => {
  let lecturas = 0;
  const { chat, canales } = preparar({ cambios: {
    obtenerMensajesViaje: async () => { lecturas++; return []; },
  } });
  await esperar();
  assert.equal(lecturas, 1);
  canales[0].conectar(true);
  canales[0].conectar(true);
  await esperar();
  assert.equal(lecturas, 2);
  canales[0].conectar(false);
  assert.equal(chat.obtenerEstado().errorConexion, true);
  canales[0].conectar(true);
  await esperar();
  assert.equal(lecturas, 3);
  assert.equal(chat.obtenerEstado().errorConexion, false);
  chat.desmontar();
});

test("C2-03 marca lo recibido al abrir y durante el modal sin confirmar una escritura fallida", async () => {
  let fallo = true;
  const solicitudes = [];
  const recibidos = [mensaje(1, { leido: null }), mensaje(2, { remitente_id: pasajero })];
  const { chat, canales } = preparar({ cambios: {
    obtenerMensajesViaje: async () => recibidos,
    marcarComoLeidos: async (_viaje, remitente, ids) => {
      assert.equal(remitente, conductor);
      solicitudes.push(ids);
      if (fallo) throw Error("sin conexión");
      return ids;
    },
  } });
  await esperar();
  assert.equal(chat.obtenerEstado().mensajes[0].leido, null);
  assert.equal(chat.obtenerEstado().errorLectura, true);
  canales[0].recibir(mensaje(3), true);
  fallo = false;
  chat.reintentarLectura();
  await esperar();
  canales[0].recibir(mensaje(4), true);
  await esperar();
  assert.deepEqual(solicitudes, [[mensaje(1).id], [mensaje(1).id, mensaje(3).id], [mensaje(4).id]]);
  assert.deepEqual(chat.obtenerEstado().mensajes.map((m) => m.leido), [true, false, true, true]);
  chat.desmontar();
});

test("C2-03 solo marca los identificadores que devolvió el servidor", async () => {
  const { chat } = preparar({ cambios: {
    obtenerMensajesViaje: async () => [mensaje(1), mensaje(2)],
    marcarComoLeidos: async () => [mensaje(1).id],
  } });
  await esperar();
  assert.deepEqual(chat.obtenerEstado().mensajes.map((fila) => fila.leido), [true, false]);
  assert.equal(chat.obtenerEstado().errorLectura, true);
  chat.desmontar();
});

test("C2-03 el bloqueo de texto y respuestas rápidas es inmediato y el borrador sobrevive al rechazo", async () => {
  const pendiente = diferir();
  const envios = [];
  const { chat } = preparar({ cambios: {
    enviarMensaje: async (_contexto, contenido, tipo) => { envios.push([contenido, tipo]); return pendiente.promesa; },
  } });
  await esperar();
  chat.cambiarBorrador("  Hola  ");
  const primero = chat.enviar("texto");
  assert.equal(chat.obtenerEstado().enviando, true);
  await Promise.all([chat.enviar("texto"), chat.enviar("quick_reply", "Voy")]);
  pendiente.resolver({ tipo: "rechazado" });
  await primero;
  assert.deepEqual(envios, [["Hola", "texto"]]);
  assert.equal(chat.obtenerEstado().borrador, "  Hola  ");
  assert.equal(chat.obtenerEstado().errorEnvio, "rechazado");
  chat.desmontar();
});

test("C2-03 concilia la confirmación con su evento y conserva un borrador editado mientras tanto", async () => {
  const pendiente = diferir();
  const { chat, canales, avisos } = preparar({ cambios: { enviarMensaje: () => pendiente.promesa } });
  await esperar();
  chat.cambiarBorrador("Hola");
  const envio = chat.enviar("texto");
  await esperar();
  chat.cambiarBorrador("Segundo mensaje");
  const confirmado = mensaje(1, { remitente_id: pasajero, contenido: "Hola" });
  canales[0].recibir(confirmado, true);
  pendiente.resolver({ tipo: "enviado", mensaje: confirmado });
  await envio;
  assert.deepEqual(chat.obtenerEstado().mensajes, [confirmado]);
  assert.equal(chat.obtenerEstado().borrador, "Segundo mensaje");
  assert.deepEqual(avisos, [[confirmado, conductor]]);
  chat.desmontar();
});

test("C2-03 un envío incierto solo vuelve a habilitarse tras consultar y revisar el chat", async () => {
  let envios = 0;
  let lecturas = 0;
  const { chat } = preparar({ cambios: {
    enviarMensaje: async () => { envios++; return { tipo: "incierto" }; },
    obtenerMensajesViaje: async () => { lecturas++; return []; },
  } });
  await esperar();
  chat.cambiarBorrador("Hola");
  await chat.enviar("texto");
  await esperar();
  assert.equal(lecturas, 2);
  assert.equal(chat.obtenerEstado().errorEnvio, "incierto");
  await chat.enviar("texto");
  await chat.enviar("quick_reply", "Voy");
  assert.equal(envios, 1);
  assert.equal(chat.obtenerEstado().borrador, "Hola");
  chat.habilitarEnvio();
  await chat.enviar("texto");
  assert.equal(envios, 2);
  chat.desmontar();
});

test("C2-03 invalidar por cierre o reasignación descarta una confirmación tardía y retira el canal", async () => {
  for (const cambio of [{ estado: "finalizado" }, { conductor_id: conductorB }]) {
    const pendiente = diferir();
    const { chat, canales, avisos } = preparar({ cambios: { enviarMensaje: () => pendiente.promesa } });
    await esperar();
    chat.cambiarBorrador("Hola");
    const envio = chat.enviar("texto");
    await esperar();
    canales[0].cambiarViaje({ ...viaje, ...cambio });
    pendiente.resolver({ tipo: "enviado", mensaje: mensaje(1, { remitente_id: pasajero }) });
    await envio;
    assert.equal(chat.obtenerEstado().cerrada, true);
    assert.deepEqual(chat.obtenerEstado().mensajes, []);
    assert.deepEqual(avisos, []);
    assert.equal(canales[0].retiros, 1);
    chat.desmontar();
  }
});

test("C2-03 sale de carga por timeout y descarta el historial que llega después", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pendiente = diferir();
  let señal;
  const { chat } = preparar({ cambios: {
    obtenerMensajesViaje: async (_contexto, _asignacion, signal) => { señal = signal; return pendiente.promesa; },
  } });
  await esperar();
  t.mock.timers.tick(12000);
  assert.equal(señal.aborted, true);
  assert.equal(chat.obtenerEstado().cargando, false);
  assert.equal(chat.obtenerEstado().errorCarga, true);
  pendiente.resolver([mensaje(1)]);
  await esperar();
  assert.deepEqual(chat.obtenerEstado().mensajes, []);
  chat.desmontar();
});

test("C2-03 cambiar de cuenta durante el envío descarta su confirmación y su aviso", async () => {
  let vigente = true;
  const pendiente = diferir();
  const { chat, avisos } = preparar({
    cuenta: () => vigente,
    cambios: { enviarMensaje: () => pendiente.promesa },
  });
  await esperar();
  chat.cambiarBorrador("Hola");
  const envio = chat.enviar("texto");
  await esperar();
  vigente = false;
  chat.invalidar();
  pendiente.resolver({ tipo: "enviado", mensaje: mensaje(1, { remitente_id: pasajero }) });
  await envio;
  assert.equal(chat.obtenerEstado().enviando, false);
  assert.equal(chat.obtenerEstado().borrador, "");
  assert.deepEqual(chat.obtenerEstado().mensajes, []);
  assert.deepEqual(avisos, []);
  chat.desmontar();
});

test("C2-03 cerrar y reabrir retira el canal anterior y conserva el bloqueo de un envío pendiente", async () => {
  const pendiente = diferir();
  let envios = 0;
  const { chat, canales } = preparar({ cambios: {
    enviarMensaje: () => { envios++; return pendiente.promesa; },
  } });
  await esperar();
  chat.cambiarBorrador("Hola");
  const envio = chat.enviar("texto");
  await esperar();
  chat.ocultar();
  chat.abrir();
  await esperar();
  canales[0].recibir(mensaje(1), true);
  await chat.enviar("quick_reply", "Voy");
  assert.equal(envios, 1);
  assert.equal(canales[0].retiros, 1);
  assert.deepEqual(chat.obtenerEstado().mensajes, []);
  pendiente.resolver({ tipo: "rechazado" });
  await envio;
  assert.equal(chat.obtenerEstado().borrador, "Hola");
  chat.desmontar();
  assert.equal(canales[1].retiros, 1);
});

test("C2-03 el conductor verifica el estado antes de consultar o enviar, incluido el panel de cobro", async () => {
  let lecturas = 0;
  let envios = 0;
  const { chat } = preparar({
    contextoChat: { viajeId: viajeA, usuarioId: conductor, rol: "conductor" },
    cambios: {
      verificarViaje: async () => ({ ...viaje, estado: "finalizado" }),
      obtenerMensajesViaje: async () => { lecturas++; return []; },
      enviarMensaje: async () => { envios++; return { tipo: "rechazado" }; },
    },
  });
  await esperar();
  await chat.enviar("quick_reply", "Voy");
  assert.equal(chat.obtenerEstado().cerrada, true);
  assert.deepEqual([lecturas, envios], [0, 0]);
  chat.desmontar();
});

test("C2-03 valida los mensajes y distingue rechazo confirmado de resultado incierto", () => {
  const valido = mensaje(1);
  assert.deepEqual(leerMensajeChat(valido), valido);
  for (const invalido of [{ id: "" }, { creado_en: "1" }, { tipo: "imagen" }, { leido: undefined }]) {
    assert.equal(leerMensajeChat({ ...valido, ...invalido }), null);
  }
  assert.equal(interpretarEnvioChat({ data: valido, status: 201, error: null }, valido).tipo, "enviado");
  assert.equal(interpretarEnvioChat({ data: null, status: 403, error: { code: "42501" } }, valido).tipo, "rechazado");
  for (const respuesta of [
    null, { data: {}, status: 201, error: null },
    { data: null, status: 406, error: { code: "PGRST116" } },
    { data: null, status: 503, error: {} },
    { data: { ...valido, remitente_id: pasajero }, status: 201, error: null },
  ]) assert.equal(interpretarEnvioChat(respuesta, valido).tipo, "incierto");
});

test("C2-03 valida la lista del servicio y deshabilita el reintento del SDK para el insert", async () => {
  let respuesta;
  const llamadas = [];
  const consulta = Object.fromEntries(
    ["select", "eq", "in", "gte", "order", "abortSignal", "insert", "single", "maybeSingle", "retry"].map((metodo) =>
      [metodo, (...args) => { llamadas.push([metodo, ...args]); return consulta; }]),
  );
  consulta.then = (resolver) => Promise.resolve(respuesta).then(resolver);
  supabase.from = () => consulta;
  const señal = new AbortController().signal;
  respuesta = { data: viaje, error: null };
  assert.deepEqual(await comunicacionViajeService.verificarViaje(viajeA, señal), viaje);
  respuesta = { data: { ...viaje, aceptado_en: undefined }, error: null };
  await assert.rejects(comunicacionViajeService.verificarViaje(viajeA, señal), /inválida/);
  respuesta = { data: null, error: { code: "red" } };
  await assert.rejects(comunicacionViajeService.obtenerMensajesViaje(contexto, asignacion, señal));
  respuesta = { data: [mensaje(1, { id: "" })], error: null };
  await assert.rejects(comunicacionViajeService.obtenerMensajesViaje(contexto, asignacion, señal), /inválido/);
  respuesta = { data: [], error: null };
  assert.deepEqual(await comunicacionViajeService.obtenerMensajesViaje(contexto, asignacion, señal), []);
  assert.ok(llamadas.some(([metodo, campo, valor]) => metodo === "gte" && campo === "creado_en" && valor === aceptadoEn));
  respuesta = { status: 201, data: mensaje(1, { contenido: "Hola", remitente_id: pasajero }), error: null };
  assert.equal((await comunicacionViajeService.enviarMensaje(contexto, "  Hola  ", "texto")).tipo, "enviado");
  assert.deepEqual(llamadas.find(([metodo]) => metodo === "retry"), ["retry", false]);
  assert.equal((await comunicacionViajeService.enviarMensaje(contexto, "a".repeat(501), "texto")).tipo, "rechazado");
});

test("C2-03 SDK reutiliza un nombre fijo pero el servicio aísla cada canal durante un remontaje", async (t) => {
  const cliente = new RealtimeClient("ws://localhost/realtime/v1", { params: { apikey: "prueba-local" } });
  t.after(() => cliente.removeAllChannels());
  const fijo = cliente.channel("chat_viaje:viaje-prueba");
  assert.equal(cliente.channel("chat_viaje:viaje-prueba"), fijo);
  await cliente.removeChannel(fijo);
  const retiro = diferir();
  supabase.channel = (nombre) => {
    const canal = cliente.channel(nombre);
    canal.subscribe = () => canal;
    return canal;
  };
  const retirados = [];
  supabase.removeChannel = async (canal) => {
    retirados.push(canal);
    await retiro.promesa;
    await cliente.removeChannel(canal);
  };
  const filas = [];
  let invalidos = 0;
  const abrir = () => comunicacionViajeService.suscribirMensajes(contexto,
    (fila) => filas.push(fila), () => {}, () => {}, () => { invalidos++; });
  const cerrarPrimero = abrir();
  const [anterior] = cliente.getChannels();
  cerrarPrimero();
  cerrarPrimero();
  const cerrarSegundo = abrir();
  const nuevo = cliente.getChannels().find((canal) => canal !== anterior);
  assert.ok(nuevo);
  assert.notEqual(anterior.topic, nuevo.topic);
  anterior.bindings.postgres_changes[0].callback({ new: mensaje(1) });
  nuevo.bindings.postgres_changes[0].callback({ new: mensaje(2, { viaje_id: viajeB }) });
  nuevo.bindings.postgres_changes[0].callback({ new: mensaje(3) });
  assert.deepEqual(filas, [mensaje(3)]);
  assert.equal(invalidos, 1);
  retiro.resolver();
  await esperar();
  assert.deepEqual(cliente.getChannels(), [nuevo]);
  assert.deepEqual(retirados, [anterior]);
  cerrarSegundo();
  await esperar();
  assert.deepEqual(cliente.getChannels(), []);
});
