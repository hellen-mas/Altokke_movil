import type { StateCreator } from "zustand/vanilla";
import { ORIGEN_EJEMPLO, type Lugar, type ViajeHistorial } from "../constants/pasajero";
import type { PuntoMapa } from "../types/tiposMapa";
import {
  obtenerLugaresViaje, rutaPorEstadoViaje, type EstadoRecuperacion, type ViajePasajero,
} from "../utils/viajePasajero";
import { detectarCancelacion, puedeCancelarViaje, type AvisoCancelacion, type SolicitudPendiente } from "../utils/operacionesViajePasajero";

export type TipoServicio = "normal" | "express" | "reserva";
export type MetodoPago = "efectivo" | "yape" | "plin";
type Actualizacion<T> = T | ((anterior: T) => T);

type LecturasViaje = {
  obtenerViajeActivoPasajero: (usuarioId: string, signal: AbortSignal) => Promise<ViajePasajero | null>;
  obtenerViajePasajero: (usuarioId: string, viajeId: string, signal: AbortSignal) => Promise<ViajePasajero | null>;
  obtenerHistorialPasajero: (usuarioId: string) => Promise<ViajeHistorial[]>;
};

const lugaresIniciales = { origen: ORIGEN_EJEMPLO, destino: null };
const borradorInicial = { ...lugaresIniciales, tipoServicio: "normal" as const, metodoPago: "efectivo" as const, metodoPagoEditado: false, pagaConBorrador: "" };
const gpsInicial = { ubicacionActual: null, siguiendoUbicacion: false, errorUbicacion: null };
const LIMITE_RECUPERACION_MS = 12000;

type OperacionViaje =
  | { tipo: "solicitud" }
  | { tipo: "oferta"; viajeId: string; ofertaId: string }
  | { tipo: "cancelacion"; viajeId: string };

const operacionesIniciales = {
  operacion: null,
  solicitudPendiente: null,
  cancelacionPorVerificar: null,
  avisoCancelacion: null,
  ofertasIgnoradas: [] as string[],
};

export interface ViajeStore {
  usuarioId: string | null;
  versionCuenta: number;
  recuperacion: EstadoRecuperacion;
  errorRecuperacion: string | null;
  viajeActivo: ViajePasajero | null;
  asignacionPorVerificar: boolean;
  operacion: OperacionViaje | null;
  solicitudPendiente: SolicitudPendiente | null;
  cancelacionPorVerificar: string | null;
  avisoCancelacion: AvisoCancelacion | null;
  ofertasIgnoradas: string[];
  origen: Lugar;
  destino: Lugar | null;
  tipoServicio: TipoServicio;
  metodoPago: MetodoPago;
  metodoPagoEditado: boolean;
  pagaConBorrador: string;
  ubicacionActual: PuntoMapa | null;
  siguiendoUbicacion: boolean;
  errorUbicacion: string | null;
  historial: ViajeHistorial[];
  cargandoHistorial: boolean;
  errorHistorial: string | null;
  cambiarCuenta: (usuarioId: string | null) => void;
  setTipoServicio: (valor: Actualizacion<TipoServicio>) => void;
  setMetodoPago: (valor: Actualizacion<MetodoPago>) => void;
  aplicarMetodoPredeterminado: (metodoPago: MetodoPago, versionCuenta: number) => void;
  setPagaConBorrador: (valor: string, versionCuenta: number) => void;
  setOrigen: (valor: Actualizacion<Lugar>) => void;
  setDestino: (valor: Actualizacion<Lugar | null>) => void;
  setUbicacionActual: (valor: PuntoMapa | null) => void;
  setSiguiendoUbicacion: (valor: boolean) => void;
  setErrorUbicacion: (valor: string | null) => void;
  limpiarViaje: (viajeId: string, versionCuenta: number) => void;
  registrarViaje: (viajeId: string, versionCuenta: number, viaje: Omit<ViajeHistorial, "id" | "fecha">) => void;
  recargarHistorial: () => Promise<void>;
  recuperarViajeActivo: (opciones?: { silenciosa?: boolean }) => Promise<boolean>;
  conciliarViajeActivo: (
    viajeId: string, versionCuenta: number, asignacion?: Pick<ViajePasajero, "conductor_id" | "aceptado_en"> | null,
  ) => Promise<boolean> | undefined;
  recibirViajeActivo: (viaje: ViajePasajero, versionCuenta: number) => boolean;
  prepararRepeticion: (viaje: ViajeHistorial, versionCuenta: number) => "confirmar" | "destino" | "origen" | null;
  bloquearOperacion: (operacion: OperacionViaje, versionCuenta: number) => (() => void) | null;
  marcarSolicitud: (pendiente: SolicitudPendiente, versionCuenta: number) => void;
  ignorarOferta: (ofertaId: string, viajeId: string, versionCuenta: number) => void;
  verificarCancelacion: (viajeId: string, versionCuenta: number) => void;
  confirmarCancelacion: (viajeId: string, versionCuenta: number) => void;
  consumirAvisoCancelacion: () => AvisoCancelacion | null;
}

function resolverValor<T>(valor: Actualizacion<T>, anterior: T): T {
  return typeof valor === "function" ? (valor as (prev: T) => T)(anterior) : valor;
}

export function crearEstadoViajePasajero(lecturas: LecturasViaje): StateCreator<ViajeStore> {
  let consultaViaje: { control: AbortController; repetir: boolean } | null = null;
  let revisionHistorial = 0;
  let ultimaCancelacion: string | null = null;

  function cancelarRecuperacion() {
    consultaViaje?.control.abort();
    consultaViaje = null;
  }

  return (set, get) => {
    const aplicarViaje = (viaje: ViajePasajero | null) => {
      const anterior = get();
      const cancelacion = viaje && detectarCancelacion(anterior.viajeActivo, viaje);
      const cambioDeViaje = anterior.viajeActivo?.id !== viaje?.id;
      if (cambioDeViaje) ultimaCancelacion = null;
      const avisar = cancelacion && cancelacion.clave !== ultimaCancelacion;
      if (avisar) ultimaCancelacion = cancelacion.clave;
      const verificada = cancelacion?.estado === "cancelado_pasajero" &&
        anterior.cancelacionPorVerificar === cancelacion.viajeId;
      const cambios: Partial<ViajeStore> = {
        solicitudPendiente: null,
        cancelacionPorVerificar: null,
        ...(cambioDeViaje ? { ofertasIgnoradas: [], avisoCancelacion: null, pagaConBorrador: "", metodoPagoEditado: false } : {}),
        ...(avisar ? {
          avisoCancelacion: {
            viajeId: cancelacion.viajeId,
            tipo: cancelacion.estado === "buscando" ? "reasignacion" : verificada ? "verificada" : "externa",
            estado: cancelacion.estado,
            motivo: cancelacion.motivo,
          },
        } : {}),
      };
      if (!viaje || rutaPorEstadoViaje(viaje.estado) === "/mapa") {
        set({
          ...cambios,
          ofertasIgnoradas: [],
          ...(get().viajeActivo ? { ...lugaresIniciales, ...gpsInicial } : {}),
          viajeActivo: null,
          asignacionPorVerificar: false,
          recuperacion: "ausente",
          errorRecuperacion: null,
        });
      } else if (!obtenerLugaresViaje(viaje) || !rutaPorEstadoViaje(viaje.estado)) {
        set({
          ...cambios,
          viajeActivo: viaje,
          asignacionPorVerificar: false,
          recuperacion: "error",
          errorRecuperacion: "Tu viaje existe, pero todavía no podemos recuperar todos sus datos.",
        });
      } else {
        set({
          ...cambios,
          viajeActivo: viaje, asignacionPorVerificar: false, recuperacion: "existente", errorRecuperacion: null,
        });
      }
    };

    return {
      ...borradorInicial,
      ...gpsInicial,
      ...operacionesIniciales,
      usuarioId: null,
      versionCuenta: 0,
      recuperacion: "verificando",
      errorRecuperacion: null,
      viajeActivo: null,
      asignacionPorVerificar: false,
      historial: [],
      cargandoHistorial: false,
      errorHistorial: null,

      cambiarCuenta: (usuarioId) => {
        if (get().usuarioId === usuarioId) return;
        cancelarRecuperacion();
        ultimaCancelacion = null;
        revisionHistorial++;
        set((state) => ({
          ...borradorInicial,
          ...gpsInicial,
          ...operacionesIniciales,
          usuarioId,
          versionCuenta: state.versionCuenta + 1,
          recuperacion: "verificando",
          errorRecuperacion: null,
          viajeActivo: null,
          asignacionPorVerificar: false,
          historial: [],
          cargandoHistorial: false,
          errorHistorial: null,
        }));
      },

      setTipoServicio: (valor) => set((s) => ({ tipoServicio: resolverValor(valor, s.tipoServicio) })),
      setMetodoPago: (valor) => set((s) => {
        const metodoPago = resolverValor(valor, s.metodoPago);
        return { metodoPago, metodoPagoEditado: true, pagaConBorrador: metodoPago === "efectivo" ? s.pagaConBorrador : "" };
      }),
      aplicarMetodoPredeterminado: (metodoPago, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta === versionCuenta && actual.recuperacion === "ausente" &&
            !actual.viajeActivo && !actual.operacion && !actual.solicitudPendiente && !actual.metodoPagoEditado) {
          set({ metodoPago, pagaConBorrador: metodoPago === "efectivo" ? actual.pagaConBorrador : "" });
        }
      },
      setPagaConBorrador: (valor, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta === versionCuenta && actual.metodoPago === "efectivo" &&
            actual.recuperacion === "ausente" && !actual.operacion && !actual.solicitudPendiente) {
          set({ pagaConBorrador: valor, metodoPagoEditado: true });
        }
      },
      setOrigen: (valor) => set((s) => ({ origen: resolverValor(valor, s.origen) })),
      setDestino: (valor) => set((s) => ({ destino: resolverValor(valor, s.destino) })),
      setUbicacionActual: (ubicacionActual) => set({ ubicacionActual }),
      setSiguiendoUbicacion: (siguiendoUbicacion) => set({ siguiendoUbicacion }),
      setErrorUbicacion: (errorUbicacion) => set({ errorUbicacion }),

      limpiarViaje: (viajeId, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta !== versionCuenta || actual.viajeActivo?.id !== viajeId) return;
        cancelarRecuperacion();
        aplicarViaje(null);
      },

      registrarViaje: (id, versionCuenta, viaje) => {
        const actual = get();
        if (actual.versionCuenta !== versionCuenta || actual.viajeActivo?.id !== id ||
            actual.viajeActivo.estado !== "finalizado") return;
        const fecha = new Date(actual.viajeActivo.creado_en || "");
        set((s) => ({
          historial: [
            { ...viaje, id, fecha },
            ...s.historial.filter((anterior) => anterior.id !== id),
          ],
        }));
      },

      recargarHistorial: async () => {
        const { usuarioId } = get();
        if (!usuarioId) return;
        const revision = ++revisionHistorial;
        set({ cargandoHistorial: true, errorHistorial: null });
        try {
          const historial = await lecturas.obtenerHistorialPasajero(usuarioId);
          if (revision === revisionHistorial) set({ historial });
        } catch (error) {
          if (revision === revisionHistorial) {
            set({ errorHistorial: error instanceof Error ? error.message : "No se pudo cargar tu historial." });
          }
        } finally {
          if (revision === revisionHistorial) set({ cargandoHistorial: false });
        }
      },

      recuperarViajeActivo: async ({ silenciosa = false } = {}) => {
        const { usuarioId, viajeActivo, solicitudPendiente } = get();
        if (!usuarioId) return false;
        cancelarRecuperacion();
        const control = new AbortController();
        const consulta = { control, repetir: false };
        consultaViaje = consulta;
        if (!silenciosa) set({ recuperacion: "verificando", errorRecuperacion: null });

        const limite = setTimeout(() => {
          if (consultaViaje !== consulta) return;
          cancelarRecuperacion();
          set({ recuperacion: "error", errorRecuperacion: "La verificación tardó demasiado. Inténtalo de nuevo." });
        }, LIMITE_RECUPERACION_MS);

        const consultar = async () => {
          if (solicitudPendiente?.tipo === "registrada") {
            const viaje = await lecturas.obtenerViajePasajero(usuarioId, solicitudPendiente.viajeId, control.signal);
            if (viaje?.id !== solicitudPendiente.viajeId || viaje.pasajero_id !== usuarioId) {
              throw new Error("No se pudo consultar la solicitud registrada");
            }
            return viaje;
          }
          let viaje = await lecturas.obtenerViajeActivoPasajero(usuarioId, control.signal);
          // Solo un viaje conocido en esta sesión puede recuperarse en estado terminal.
          if (!control.signal.aborted && !viaje && viajeActivo) {
            viaje = await lecturas.obtenerViajePasajero(usuarioId, viajeActivo.id, control.signal);
            if (viaje && viaje.id !== viajeActivo.id) throw new Error("Viaje distinto al solicitado");
          }
          if (viaje && (viaje.pasajero_id !== usuarioId ||
              (viaje.estado === "finalizado" && viaje.id !== viajeActivo?.id))) {
            throw new Error("El viaje no pertenece al contexto actual");
          }
          return viaje;
        };
        const cancelada = new Promise<null>((resolver) => {
          control.signal.addEventListener("abort", () => resolver(null), { once: true });
        });

        try {
          let resultado;
          do {
            consulta.repetir = false;
            resultado = await Promise.race([
              consultar().then((viaje) => ({ viaje }), () => ({ error: true } as const)),
              cancelada,
            ]);
            if (!resultado || consultaViaje !== consulta) return false;
          } while (consulta.repetir);

          if ("error" in resultado) {
            set({ recuperacion: "error", errorRecuperacion: "No se pudo verificar tu viaje. Inténtalo de nuevo." });
          } else {
            aplicarViaje(resultado.viaje);
          }
          return true;
        } finally {
          clearTimeout(limite);
          if (consultaViaje === consulta) consultaViaje = null;
        }
      },

      conciliarViajeActivo: (viajeId, versionCuenta, asignacion) => {
        const actual = get();
        if (actual.versionCuenta !== versionCuenta || actual.viajeActivo?.id !== viajeId) return;

        if (asignacion !== undefined && (
          asignacion?.conductor_id !== actual.viajeActivo.conductor_id ||
          asignacion?.aceptado_en !== actual.viajeActivo.aceptado_en
        )) {
          set({ asignacionPorVerificar: true });
        }
        // Un evento puede haber llegado después de iniciarse el SELECT. Su payload
        // tampoco es necesariamente más reciente que el snapshot ya recuperado.
        if (consultaViaje) consultaViaje.repetir = true;
        else return get().recuperarViajeActivo({ silenciosa: true });
      },

      recibirViajeActivo: (viaje, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta !== versionCuenta || viaje.pasajero_id !== actual.usuarioId ||
            actual.viajeActivo) return false;

        // La respuesta de creación solo inicializa. Una recuperación previa puede conocer un estado más nuevo.
        cancelarRecuperacion();
        aplicarViaje(viaje);
        return true;
      },

      prepararRepeticion: (viaje, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta !== versionCuenta || actual.recuperacion !== "ausente") return null;
        set({ destino: viaje.lugarDestino ?? null, pagaConBorrador: "" });
        if (!viaje.lugarDestino) return "destino";
        return actual.origen.id === ORIGEN_EJEMPLO.id ? "origen" : "confirmar";
      },

      bloquearOperacion: (operacion, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta !== versionCuenta || !actual.usuarioId || actual.operacion) return null;
        if (operacion.tipo === "solicitud") {
          if (actual.recuperacion !== "ausente" || actual.solicitudPendiente) return null;
        } else {
          if (actual.recuperacion !== "existente" || actual.viajeActivo?.id !== operacion.viajeId) return null;
          if (operacion.tipo === "oferta" && actual.viajeActivo.estado !== "buscando") return null;
          if (operacion.tipo === "cancelacion" &&
              (actual.cancelacionPorVerificar || !puedeCancelarViaje(actual.viajeActivo.estado))) return null;
        }
        set({ operacion });
        return () => {
          if (get().versionCuenta === versionCuenta && get().operacion === operacion) set({ operacion: null });
        };
      },

      marcarSolicitud: (solicitudPendiente, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta !== versionCuenta || !actual.usuarioId || actual.viajeActivo) return;
        cancelarRecuperacion();
        set({ solicitudPendiente, recuperacion: "verificando", errorRecuperacion: null });
      },

      ignorarOferta: (ofertaId, viajeId, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta === versionCuenta && actual.viajeActivo?.id === viajeId &&
            !actual.operacion && !actual.ofertasIgnoradas.includes(ofertaId)) {
          set({ ofertasIgnoradas: [...actual.ofertasIgnoradas, ofertaId] });
        }
      },

      verificarCancelacion: (viajeId, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta !== versionCuenta) return;
        if (actual.viajeActivo?.id === viajeId) {
          set({ cancelacionPorVerificar: viajeId });
        } else if (actual.avisoCancelacion?.viajeId === viajeId && actual.avisoCancelacion.estado === "cancelado_pasajero") {
          set({ avisoCancelacion: { ...actual.avisoCancelacion, tipo: "verificada" } });
        }
      },

      confirmarCancelacion: (viajeId, versionCuenta) => {
        const actual = get();
        if (actual.versionCuenta !== versionCuenta) return;
        if (actual.viajeActivo?.id === viajeId) {
          actual.limpiarViaje(viajeId, versionCuenta);
          set({ avisoCancelacion: { viajeId, tipo: "propia", estado: "cancelado_pasajero", motivo: null } });
        } else if (actual.avisoCancelacion?.viajeId === viajeId && actual.avisoCancelacion.estado === "cancelado_pasajero") {
          set({ avisoCancelacion: { ...actual.avisoCancelacion, tipo: "propia" } });
        }
      },

      consumirAvisoCancelacion: () => {
        const { avisoCancelacion } = get();
        if (avisoCancelacion) set({ avisoCancelacion: null });
        return avisoCancelacion;
      },
    };
  };
}
