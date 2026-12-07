import type { ViajePasajero } from "./viajePasajero";
import type { ContraofertaViaje, ResultadoSeleccionOferta } from "../services/contraofertaService";

interface RespuestaRpc {
  data: unknown;
  error: { code?: string; message: string } | null;
  status: number;
}

export type FalloOperacion =
  | { tipo: "incierta" }
  | { tipo: "conflicto" }
  | { tipo: "rechazada"; mensaje: string };

export function interpretarFalloRpc({ error, status }: RespuestaRpc): FalloOperacion {
  if (error?.code === "23505") return { tipo: "conflicto" };
  if (!error || status < 400 || status >= 500 || status === 408) return { tipo: "incierta" };
  return { tipo: "rechazada", mensaje: error.message };
}

export async function enviarUnaVez<T>(enviar: (signal: AbortSignal) => PromiseLike<T>): Promise<T | null> {
  const control = new AbortController();
  let limite: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      new Promise<null>((resolver) => {
        limite = setTimeout(() => {
          control.abort();
          resolver(null);
        }, 12000);
      }),
      Promise.resolve(enviar(control.signal)),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(limite);
  }
}

export function cotizacionLista(datos: { data?: number; isFetching: boolean; isError: boolean }) {
  return !datos.isFetching && !datos.isError &&
    typeof datos.data === "number" && Number.isFinite(datos.data) && datos.data > 0;
}

export function cotizacionSigueVigente(
  vista: { data?: number; dataUpdatedAt: number },
  actual?: { data?: number; dataUpdatedAt: number; status: string; fetchStatus: string; isInvalidated: boolean },
) {
  return Boolean(actual && !actual.isInvalidated && actual.fetchStatus === "idle" && actual.status === "success" &&
    vista.data === actual.data && vista.dataUpdatedAt === actual.dataUpdatedAt);
}

export type ResultadoSolicitud = FalloOperacion | { tipo: "registrada"; viajeId: string };
export type SolicitudPendiente = Exclude<ResultadoSolicitud, { tipo: "rechazada" }>;

export function interpretarSolicitud(respuesta: RespuestaRpc | null): ResultadoSolicitud {
  if (!respuesta || respuesta.error) return respuesta ? interpretarFalloRpc(respuesta) : { tipo: "incierta" };
  const datos = respuesta.data;
  if (datos && typeof datos === "object" && "success" in datos && datos.success === true &&
      "viaje_id" in datos && typeof datos.viaje_id === "string" && datos.viaje_id.trim()) {
    return { tipo: "registrada", viajeId: datos.viaje_id };
  }
  return { tipo: "incierta" };
}

export const ESTADOS_CANCELABLES = ["buscando", "aceptado", "en_camino_origen", "esperando_pasajero"] as const;

export function puedeCancelarViaje(estado: string | null | undefined) {
  return ESTADOS_CANCELABLES.some((permitido) => permitido === estado);
}

export type ResultadoCancelacion = FalloOperacion | { tipo: "confirmada" };

export function interpretarCancelacion(respuesta: RespuestaRpc | null): ResultadoCancelacion {
  if (!respuesta) return { tipo: "incierta" };
  if (respuesta.error || respuesta.status < 200 || respuesta.status >= 300) return interpretarFalloRpc(respuesta);
  return { tipo: "confirmada" };
}

export type SeleccionOferta = FalloOperacion
  | { tipo: "noDisponible"; mensaje: string }
  | { tipo: "aceptada"; oferta: ResultadoSeleccionOferta };

export function interpretarSeleccion(respuesta: RespuestaRpc | null): SeleccionOferta {
  if (!respuesta) return { tipo: "incierta" };
  if (respuesta.error) {
    const fallo = interpretarFalloRpc(respuesta);
    if (fallo.tipo === "rechazada" && respuesta.error.code === "P0001" &&
        /expirado|no (?:se encuentra|está) disponible|no encontrad[ao]|ya fue aceptado|ya tiene un viaje activo|no cumple el saldo mínimo/.test(fallo.mensaje)) {
      return { tipo: "noDisponible", mensaje: fallo.mensaje };
    }
    return fallo;
  }
  const oferta = respuesta.data as Partial<ResultadoSeleccionOferta> | null;
  if (oferta?.success !== true || oferta.estado !== "aceptado" ||
      typeof oferta.viaje_id !== "string" || !oferta.viaje_id ||
      typeof oferta.conductor_id !== "string" || !oferta.conductor_id ||
      typeof oferta.tarifa_final !== "number" || !Number.isFinite(oferta.tarifa_final) || oferta.tarifa_final <= 0 ||
      [oferta.paga_con, oferta.vuelto_estimado].some((valor) =>
        valor != null && (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0))) {
    return { tipo: "incierta" };
  }
  return { tipo: "aceptada", oferta: { ...oferta, success: true, estado: oferta.estado,
    viaje_id: oferta.viaje_id, conductor_id: oferta.conductor_id, tarifa_final: oferta.tarifa_final } };
}

export function ofertasVisibles(ofertas: readonly ContraofertaViaje[], ignoradas: readonly string[], ahora: number) {
  return ofertas.filter((oferta) =>
    oferta.estado === "pendiente" && !ignoradas.includes(oferta.id) && Date.parse(oferta.expira_en) > ahora);
}

export function ofertaSinCambios(anterior: ContraofertaViaje, vigente: ContraofertaViaje) {
  return anterior.actualizado_en === vigente.actualizado_en && anterior.tarifa_ofertada === vigente.tarifa_ofertada;
}

export function crearRefrescoOfertas(cancelar: () => Promise<void>, recargar: () => Promise<void>) {
  let activo = true;
  let programada = false;
  return {
    refrescar: async () => {
      if (!activo || programada) return;
      programada = true;
      try {
        // Descarta la respuesta pendiente antes de consultar la lista de nuevo.
        await cancelar();
      } finally {
        programada = false;
      }
      if (activo) await recargar();
    },
    detener: () => { activo = false; },
  };
}

type DatosCancelacion = Pick<ViajePasajero,
  "id" | "estado" | "pasajero_id" | "conductor_id" | "cancelado_por" | "motivo_cancelacion" | "actualizado_en"
>;

export function detectarCancelacion(anterior: DatosCancelacion | null, actual: DatosCancelacion) {
  if (anterior?.id !== actual.id || !actual.cancelado_por || !actual.actualizado_en) return null;
  const terminal = actual.estado === "cancelado_conductor" || actual.estado === "cancelado_pasajero";
  const reabierto = actual.estado === "buscando" && actual.cancelado_por !== actual.pasajero_id &&
    (anterior.conductor_id === actual.cancelado_por ||
      (anterior.estado === "buscando" && anterior.cancelado_por !== actual.cancelado_por));
  if (!terminal && !reabierto) return null;
  return {
    clave: JSON.stringify([actual.id, actual.cancelado_por, actual.actualizado_en]),
    viajeId: actual.id,
    actorId: actual.cancelado_por,
    fecha: actual.actualizado_en,
    estado: actual.estado,
    motivo: actual.motivo_cancelacion?.trim() || null,
  };
}

export type AvisoCancelacion = {
  viajeId: string;
  tipo: "propia" | "verificada" | "externa" | "reasignacion";
  estado: ViajePasajero["estado"];
  motivo: string | null;
};

export function recuperarConexionAcotada(
  recuperar: () => Promise<unknown>,
  demoras: readonly number[] = [4000, 8000, 16000],
) {
  let activo = true;
  let siguiente = 0;
  let turno: ReturnType<typeof setTimeout> | undefined;
  const agendar = () => {
    if (!activo || siguiente >= demoras.length) return;
    turno = setTimeout(() => {
      void Promise.resolve().then(() => { if (activo) return recuperar(); }).then(agendar, agendar);
    }, demoras[siguiente++]);
  };
  agendar();
  return () => {
    activo = false;
    clearTimeout(turno);
  };
}
