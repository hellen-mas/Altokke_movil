import type { MensajeInApp, comunicacionViajeService } from "../services/comunicacionViajeService";
import { asignacionChat, instanteChat, mensajeDeConversacion, mismaFechaChat, textoChat } from "./chatViaje";
import type { AsignacionChat, ContextoChat } from "./chatViaje";
import { enviarUnaVez } from "./operacionesViajePasajero";

type ServiciosChat = Pick<typeof comunicacionViajeService,
  "verificarViaje" | "obtenerMensajesViaje" | "marcarComoLeidos" | "enviarMensaje" | "notificarMensaje" | "suscribirMensajes"
>;

type EstadoChat = {
  mensajes: MensajeInApp[];
  cargando: boolean;
  errorCarga: boolean;
  errorConexion: boolean;
  errorLectura: boolean;
  errorEnvio: "rechazado" | "incierto" | null;
  enviando: boolean;
  habilitado: boolean;
  cerrada: boolean;
  borrador: string;
};

function limitarConsulta(alVencer: () => void) {
  const control = new AbortController();
  const limite = setTimeout(() => {
    control.abort();
    alVencer();
  }, 12000);
  return {
    signal: control.signal,
    cancelar() {
      clearTimeout(limite);
      control.abort();
    },
    finalizar: () => clearTimeout(limite),
  };
}

export function crearConversacionChat(
  contexto: ContextoChat,
  servicio: ServiciosChat,
  vigente: () => boolean,
  avisarMensaje: (mensaje: MensajeInApp) => void,
) {
  const inicial: EstadoChat = {
    mensajes: [], cargando: true, errorCarga: false, errorConexion: false, errorLectura: false,
    errorEnvio: null, enviando: false, habilitado: false, cerrada: false, borrador: "",
  };
  let estado = inicial;
  let montada = false;
  let visible = false;
  let version = 0;
  let versionCanal = 0;
  let asignacion: AsignacionChat | null = null;
  let lectura: ReturnType<typeof limitarConsulta> | undefined;
  let marcado: ReturnType<typeof limitarConsulta> | undefined;
  let retirarCanal: (() => void) | undefined;
  const eventosAntesDeVerificar = new Map<string, MensajeInApp>();
  const oyentes = new Set<() => void>();
  const cambiar = (cambios: Partial<EstadoChat>) => {
    estado = { ...estado, ...cambios };
    oyentes.forEach((avisar) => avisar());
  };
  const actual = () => montada && vigente() && !estado.cerrada;
  const abierta = () => visible && actual();

  function ocultar() {
    visible = false;
    retirarCanal?.();
    retirarCanal = undefined;
    lectura?.cancelar();
    lectura = undefined;
    marcado?.cancelar();
    marcado = undefined;
    eventosAntesDeVerificar.clear();
    if (montada) cambiar({ cargando: false, habilitado: false });
  }

  function cerrar() {
    version++;
    ocultar();
    asignacion = null;
    cambiar({ ...inicial, cargando: false, cerrada: true });
  }

  function corresponde(viaje: unknown) {
    const nueva = asignacionChat(viaje, contexto);
    if (!nueva || (asignacion && (asignacion.interlocutorId !== nueva.interlocutorId ||
        !mismaFechaChat(asignacion.aceptadoEn, nueva.aceptadoEn)))) {
      cerrar();
      return null;
    }
    return nueva;
  }

  function incorporar(filas: Iterable<MensajeInApp>) {
    if (!asignacion) return;
    const porId = new Map(estado.mensajes.map((mensaje) => [mensaje.id, mensaje]));
    for (const fila of filas) {
      if (!mensajeDeConversacion(fila, contexto, asignacion)) continue;
      const anterior = porId.get(fila.id);
      porId.set(fila.id, anterior?.leido === true ? { ...fila, leido: true } : fila);
    }
    cambiar({ mensajes: [...porId.values()].sort((a, b) =>
      instanteChat(a.creado_en) - instanteChat(b.creado_en) || a.id.localeCompare(b.id)) });
  }

  async function marcarPendientes() {
    if (!abierta() || !estado.habilitado || !asignacion || marcado || estado.errorLectura) return;
    const { interlocutorId } = asignacion;
    const ids = estado.mensajes.filter((fila) => !fila.leido && fila.remitente_id === interlocutorId)
      .slice(0, 100).map((fila) => fila.id);
    if (!ids.length) return;
    const solicitud = limitarConsulta(() => {
      if (marcado !== solicitud) return;
      marcado = undefined;
      if (abierta()) cambiar({ errorLectura: true });
    });
    marcado = solicitud;
    try {
      const confirmados = new Set(await servicio.marcarComoLeidos(contexto.viajeId, interlocutorId, ids, solicitud.signal));
      if (!abierta() || marcado !== solicitud) return;
      const mensajes = estado.mensajes.map((fila) =>
        confirmados.has(fila.id) ? { ...fila, leido: true } : fila);
      cambiar({ mensajes, errorLectura: mensajes.some((fila) => !fila.leido && ids.includes(fila.id)) });
    } catch {
      if (abierta() && marcado === solicitud) cambiar({ errorLectura: true });
    } finally {
      solicitud.finalizar();
      if (marcado === solicitud) {
        marcado = undefined;
        if (abierta() && !estado.errorLectura) void marcarPendientes();
      }
    }
  }

  async function recargar() {
    if (!abierta()) return;
    lectura?.cancelar();
    const solicitud = limitarConsulta(() => {
      if (!esVigente()) return;
      lectura = undefined;
      cambiar({ errorCarga: true, cargando: false });
    });
    lectura = solicitud;
    const esVigente = () => abierta() && lectura === solicitud;
    cambiar({ cargando: true, errorCarga: false });
    try {
      const viaje = await servicio.verificarViaje(contexto.viajeId, solicitud.signal);
      if (!esVigente()) return;
      const confirmada = corresponde(viaje);
      if (!confirmada) return;
      asignacion = confirmada;
      incorporar(eventosAntesDeVerificar.values());
      eventosAntesDeVerificar.clear();
      cambiar({ habilitado: true });
      void marcarPendientes();
      const historial = await servicio.obtenerMensajesViaje(contexto, confirmada, solicitud.signal);
      if (!esVigente()) return;
      // Conserva lo que llegó por Realtime durante la consulta.
      incorporar(historial);
      void marcarPendientes();
    } catch {
      if (esVigente()) cambiar({ errorCarga: true });
    } finally {
      solicitud.finalizar();
      if (esVigente()) {
        lectura = undefined;
        cambiar({ cargando: false });
      }
    }
  }

  function abrir() {
    if (!montada || !vigente() || visible) return;
    if (estado.cerrada) cambiar(inicial);
    visible = true;
    cambiar({ cargando: true, errorConexion: false, errorLectura: false });
    const turno = ++versionCanal;
    const canalVigente = () => abierta() && turno === versionCanal;
    let conectado = false;
    retirarCanal = servicio.suscribirMensajes(contexto, (mensaje, nuevo) => {
      if (!canalVigente()) return;
      if (!estado.habilitado) {
        const anterior = eventosAntesDeVerificar.get(mensaje.id);
        if (!anterior?.leido || mensaje.leido) eventosAntesDeVerificar.set(mensaje.id, mensaje);
        return;
      }
      if (!asignacion || !mensajeDeConversacion(mensaje, contexto, asignacion)) return;
      const avisar = nuevo && mensaje.remitente_id !== contexto.usuarioId &&
        !estado.mensajes.some((fila) => fila.id === mensaje.id);
      incorporar([mensaje]);
      if (avisar) avisarMensaje(mensaje);
      void marcarPendientes();
    }, (viaje) => {
      if (!canalVigente()) return;
      if (corresponde(viaje) && !asignacion) void recargar();
    }, (suscrito) => {
      if (!canalVigente()) return;
      cambiar({ errorConexion: !suscrito });
      if (suscrito && !conectado) void recargar();
      conectado = suscrito;
    }, () => {
      if (canalVigente() && !lectura) void recargar();
    });
    if (!canalVigente()) {
      retirarCanal?.();
      retirarCanal = undefined;
    } else if (!lectura) void recargar();
  }

  async function enviar(tipo: "texto" | "quick_reply", texto = estado.borrador, alIniciar?: () => void) {
    const contenido = textoChat(texto);
    if (!abierta() || !estado.habilitado || estado.enviando || estado.errorEnvio === "incierto" || !contenido) return;
    const turno = version;
    const vigenteEnvio = () => actual() && turno === version;
    cambiar({ enviando: true, errorEnvio: null });
    let envioIniciado = false;
    try {
      alIniciar?.();
      const verificacion = await enviarUnaVez(async (signal) => ({
        viaje: await servicio.verificarViaje(contexto.viajeId, signal),
      }));
      if (!vigenteEnvio() || !visible) return;
      if (!verificacion) {
        cambiar({ errorEnvio: "rechazado" });
        return;
      }
      if (!corresponde(verificacion.viaje)) return;
      envioIniciado = true;
      const resultado = await servicio.enviarMensaje(contexto, contenido, tipo);
      if (!vigenteEnvio()) return;
      if (resultado.tipo === "enviado" && asignacion) {
        incorporar([resultado.mensaje]);
        servicio.notificarMensaje(resultado.mensaje, asignacion.interlocutorId);
        if (tipo === "texto" && estado.borrador.trim() === contenido) cambiar({ borrador: "" });
      } else if (resultado.tipo !== "enviado") {
        cambiar({ errorEnvio: resultado.tipo });
        if (resultado.tipo === "incierto") void recargar();
      }
    } catch {
      if (vigenteEnvio()) {
        cambiar({ errorEnvio: envioIniciado ? "incierto" : "rechazado" });
        if (envioIniciado) void recargar();
      }
    } finally {
      if (vigenteEnvio()) cambiar({ enviando: false });
    }
  }

  return {
    obtenerEstado: () => estado,
    suscribir(avisar: () => void) {
      oyentes.add(avisar);
      return () => { oyentes.delete(avisar); };
    },
    montar() { montada = true; },
    invalidar: cerrar,
    desmontar() {
      montada = false;
      version++;
      ocultar();
      asignacion = null;
      estado = inicial;
    },
    abrir,
    ocultar,
    recargar,
    cambiarBorrador: (borrador: string) => { if (abierta()) cambiar({ borrador }); },
    enviar,
    reintentarLectura() {
      cambiar({ errorLectura: false });
      void marcarPendientes();
    },
    habilitarEnvio() {
      if (abierta() && !estado.errorCarga && !estado.cargando && estado.errorEnvio === "incierto") {
        cambiar({ errorEnvio: null });
      }
    },
  };
}
