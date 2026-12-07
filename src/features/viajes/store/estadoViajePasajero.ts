import type { StateCreator } from "zustand/vanilla";
import { ORIGEN_EJEMPLO, type Lugar, type ViajeHistorial } from "../constants/pasajero";
import type { PuntoMapa } from "../types/tiposMapa";
import {
  obtenerLugaresViaje, rutaPorEstadoViaje, type EstadoRecuperacion, type ViajePasajero,
} from "../utils/viajePasajero";

export type TipoServicio = "normal" | "express" | "reserva";
export type MetodoPago = "efectivo" | "yape" | "plin";
type Actualizacion<T> = T | ((anterior: T) => T);

type LecturasViaje = {
  obtenerViajeActivoPasajero: (usuarioId: string, signal: AbortSignal) => Promise<ViajePasajero | null>;
  obtenerViajePasajero: (usuarioId: string, viajeId: string, signal: AbortSignal) => Promise<ViajePasajero | null>;
  obtenerHistorialPasajero: (usuarioId: string) => Promise<ViajeHistorial[]>;
};

const lugaresIniciales = { origen: ORIGEN_EJEMPLO, destino: null };
const borradorInicial = { ...lugaresIniciales, tipoServicio: "normal" as const, metodoPago: "efectivo" as const };
const gpsInicial = { ubicacionActual: null, siguiendoUbicacion: false, errorUbicacion: null };
const LIMITE_RECUPERACION_MS = 12000;

export interface ViajeStore {
  usuarioId: string | null;
  versionCuenta: number;
  recuperacion: EstadoRecuperacion;
  errorRecuperacion: string | null;
  viajeActivo: ViajePasajero | null;
  asignacionPorVerificar: boolean;
  origen: Lugar;
  destino: Lugar | null;
  tipoServicio: TipoServicio;
  metodoPago: MetodoPago;
  ubicacionActual: PuntoMapa | null;
  siguiendoUbicacion: boolean;
  errorUbicacion: string | null;
  historial: ViajeHistorial[];
  cargandoHistorial: boolean;
  errorHistorial: string | null;
  cambiarCuenta: (usuarioId: string | null) => void;
  setTipoServicio: (valor: Actualizacion<TipoServicio>) => void;
  setMetodoPago: (valor: Actualizacion<MetodoPago>) => void;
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
  ) => void;
  recibirViajeActivo: (viaje: ViajePasajero, versionCuenta: number) => boolean;
  prepararRepeticion: (viaje: ViajeHistorial, versionCuenta: number) => "confirmar" | "destino" | "origen" | null;
}

function resolverValor<T>(valor: Actualizacion<T>, anterior: T): T {
  return typeof valor === "function" ? (valor as (prev: T) => T)(anterior) : valor;
}

export function crearEstadoViajePasajero(lecturas: LecturasViaje): StateCreator<ViajeStore> {
  let consultaViaje: { control: AbortController; repetir: boolean } | null = null;
  let revisionHistorial = 0;

  function cancelarRecuperacion() {
    consultaViaje?.control.abort();
    consultaViaje = null;
  }

  return (set, get) => {
    const aplicarViaje = (viaje: ViajePasajero | null) => {
      if (!viaje || rutaPorEstadoViaje(viaje.estado) === "/mapa") {
        set({
          ...(get().viajeActivo ? { ...lugaresIniciales, ...gpsInicial } : {}),
          viajeActivo: null,
          asignacionPorVerificar: false,
          recuperacion: "ausente",
          errorRecuperacion: null,
        });
      } else if (!obtenerLugaresViaje(viaje) || !rutaPorEstadoViaje(viaje.estado)) {
        set({
          viajeActivo: viaje,
          asignacionPorVerificar: false,
          recuperacion: "error",
          errorRecuperacion: "Tu viaje existe, pero todavía no podemos recuperar todos sus datos.",
        });
      } else {
        set({
          viajeActivo: viaje, asignacionPorVerificar: false, recuperacion: "existente", errorRecuperacion: null,
        });
      }
    };

    return {
      ...borradorInicial,
      ...gpsInicial,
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
        revisionHistorial++;
        set((state) => ({
          ...borradorInicial,
          ...gpsInicial,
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
      setMetodoPago: (valor) => set((s) => ({ metodoPago: resolverValor(valor, s.metodoPago) })),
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
        set((s) => ({
          historial: [
            { ...viaje, id, fecha: new Date() },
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
        const { usuarioId, viajeActivo } = get();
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
        else void get().recuperarViajeActivo({ silenciosa: true });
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
        set({ destino: viaje.lugarDestino ?? null });
        if (!viaje.lugarDestino) return "destino";
        return actual.origen.id === ORIGEN_EJEMPLO.id ? "origen" : "confirmar";
      },
    };
  };
}
