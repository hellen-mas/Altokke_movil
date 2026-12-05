import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { almacenamientoSeguro } from "@/shared/api/almacenamientoSeguro";
import {
  type NotificacionItem,
  PREFERENCIAS_POR_DEFECTO,
  type PreferenciasNotificaciones,
} from "../types/notificaciones";
import { pasajeroService } from "@/features/pasajeros/services/pasajeroService";

import { formatearHora } from "@/shared/utils/formato";

const LIMITE_HISTORIAL = 50;
const NOTIFICACIONES_VACIAS: NotificacionItem[] = [];
let colaPreferencias: Promise<void> = Promise.resolve();
let generacionCuenta = 0;

export function crearNotificacionBienvenida(): NotificacionItem {
  const ahora = new Date();
  return {
    id: "sistema_bienvenida",
    icono: "shield-checkmark-outline",
    titulo: "Bienvenido a Altokke",
    mensaje:
      "Tu cuenta de pasajero está lista para solicitar mototaxis seguros en Bagua.",
    hora: formatearHora(ahora),
    fechaIso: ahora.toISOString(),
    leida: false,
    tipo: "sistema",
  };
}

export function mapearEstadoANotificacion(
  viajeId: string,
  estado: string,
  fecha: Date = new Date(),
  conductorNombre?: string
): NotificacionItem | null {
  const hora = formatearHora(fecha);
  const fechaIso = fecha.toISOString();
  const id = `${viajeId}_${estado}`;

  switch (estado) {
    case "aceptado":
      return {
        id,
        viajeId,
        estadoViaje: estado,
        icono: "checkmark-circle-outline",
        titulo: "Conductor asignado",
        mensaje: conductorNombre
          ? `${conductorNombre} ha aceptado tu viaje y se dirige hacia tu ubicación.`
          : "Un conductor ha aceptado tu viaje y se dirige hacia tu ubicación.",
        hora,
        fechaIso,
        leida: false,
        tipo: "viaje",
      };
    case "en_camino_origen":
      return {
        id,
        viajeId,
        estadoViaje: estado,
        icono: "navigate-outline",
        titulo: "Conductor en camino",
        mensaje: "El mototaxi está en camino al punto de recogida.",
        hora,
        fechaIso,
        leida: false,
        tipo: "viaje",
      };
    case "esperando_pasajero":
      return {
        id,
        viajeId,
        estadoViaje: estado,
        icono: "notifications-outline",
        titulo: "¡Tu mototaxi ha llegado!",
        mensaje: "El conductor te está esperando en el punto de encuentro.",
        hora,
        fechaIso,
        leida: false,
        tipo: "viaje",
      };
    case "en_viaje":
      return {
        id,
        viajeId,
        estadoViaje: estado,
        icono: "speedometer-outline",
        titulo: "Viaje iniciado",
        mensaje: "Tu viaje ha iniciado. ¡Que tengas un recorrido seguro!",
        hora,
        fechaIso,
        leida: false,
        tipo: "viaje",
      };
    case "finalizado":
      return {
        id,
        viajeId,
        estadoViaje: estado,
        icono: "flag-outline",
        titulo: "Viaje finalizado",
        mensaje: "Has llegado a tu destino. Recuerda calificar el servicio del conductor.",
        hora,
        fechaIso,
        leida: false,
        tipo: "viaje",
      };
    case "cancelado_conductor":
      return {
        id,
        viajeId,
        estadoViaje: estado,
        icono: "alert-circle-outline",
        titulo: "Viaje cancelado por el conductor",
        mensaje:
          "El conductor no pudo continuar con el viaje. Puedes solicitar otro mototaxi de inmediato.",
        hora,
        fechaIso,
        leida: false,
        tipo: "viaje",
      };
    case "cancelado_pasajero":
      return {
        id,
        viajeId,
        estadoViaje: estado,
        icono: "close-circle-outline",
        titulo: "Viaje cancelado",
        mensaje: "Has cancelado tu solicitud de viaje exitosamente.",
        hora,
        fechaIso,
        leida: false,
        tipo: "viaje",
      };
    default:
      return null;
  }
}

export interface NotificacionesStore {
  usuarioId: string | null;
  notificaciones: NotificacionItem[];
  preferencias: PreferenciasNotificaciones;
  cargando: boolean;

  // Acciones
  activarCuenta: (usuarioId: string) => void;
  marcarComoLeida: (id: string) => void;
  marcarTodasLeidas: () => void;
  eliminarNotificacion: (id: string) => void;
  actualizarPreferencia: (
    clave: keyof PreferenciasNotificaciones,
    valor: boolean,
    userId?: string | null
  ) => Promise<void>;
  procesarEstadoViaje: (
    viajeId: string,
    estado: string,
    metadata?: { conductorNombre?: string }
  ) => void;
  limpiarNotificaciones: () => void;
}

export const useNotificacionesStore = create<NotificacionesStore>()(
  persist(
    (set, get) => ({
      usuarioId: null,
      notificaciones: NOTIFICACIONES_VACIAS,
      preferencias: PREFERENCIAS_POR_DEFECTO,
      cargando: false,

      limpiarNotificaciones: () => {
        generacionCuenta++;
        set({
          usuarioId: null,
          notificaciones: NOTIFICACIONES_VACIAS,
          preferencias: PREFERENCIAS_POR_DEFECTO,
          cargando: false,
        });
      },

      activarCuenta: (usuarioId) => {
        if (get().usuarioId === usuarioId) return;
        generacionCuenta++;
        set({
          usuarioId,
          notificaciones: [crearNotificacionBienvenida()],
          preferencias: PREFERENCIAS_POR_DEFECTO,
        });
      },

      marcarComoLeida: (id) =>
        set((state) => ({
          notificaciones: state.notificaciones.map((item) =>
            item.id === id ? { ...item, leida: true } : item
          ),
        })),

      marcarTodasLeidas: () =>
        set((state) => ({
          notificaciones: state.notificaciones.map((item) => ({
            ...item,
            leida: true,
          })),
        })),

      eliminarNotificacion: (id) =>
        set((state) => ({
          notificaciones: state.notificaciones.filter((item) => item.id !== id),
        })),

      actualizarPreferencia: (clave, valor, userId) => {
        const generacion = generacionCuenta;
        const operacion = colaPreferencias.then(async () => {
          if (!userId || get().usuarioId !== userId || generacion !== generacionCuenta) return;
          const previo = get().preferencias;
          const siguiente = { ...previo, [clave]: valor };
          set({ preferencias: siguiente });
          try {
            await pasajeroService.guardarPreferencias(userId, { notificaciones: siguiente });
          } catch {
            if (get().usuarioId === userId && generacion === generacionCuenta) {
              set({ preferencias: previo });
              throw new Error("No se pudo guardar la preferencia de notificaciones.");
            }
          }
        });
        colaPreferencias = operacion.catch(() => {});
        return operacion;
      },

      procesarEstadoViaje: (viajeId, estado, metadata) => {
        const { usuarioId, preferencias, notificaciones } = get();

        // Verificar si las notificaciones de viaje están activadas
        if (!usuarioId || !preferencias.viaje) {
          return;
        }

        const idEvento = `${viajeId}_${estado}`;
        if (notificaciones.some((n) => n.id === idEvento)) {
          return;
        }

        const nuevaNotificacion = mapearEstadoANotificacion(
          viajeId,
          estado,
          new Date(),
          metadata?.conductorNombre
        );

        if (!nuevaNotificacion) {
          return;
        }

        set((state) => ({
          notificaciones: [nuevaNotificacion, ...state.notificaciones].slice(0, LIMITE_HISTORIAL),
        }));
      },

    }),
    {
      name: "altokke-notificaciones-almacenadas",
      storage: createJSONStorage(() => almacenamientoSeguro),
      version: 1,
      skipHydration: true,
      migrate: () => ({
        usuarioId: null,
        notificaciones: NOTIFICACIONES_VACIAS,
        preferencias: PREFERENCIAS_POR_DEFECTO,
      }),
      merge: (persistido, actual) => {
        const anterior = persistido as Partial<NotificacionesStore> | undefined;
        if (!anterior?.usuarioId || actual.usuarioId) return actual;
        return {
          ...actual,
          usuarioId: anterior.usuarioId,
          notificaciones: (anterior.notificaciones ?? NOTIFICACIONES_VACIAS).slice(0, LIMITE_HISTORIAL),
          preferencias: { ...PREFERENCIAS_POR_DEFECTO, ...anterior.preferencias },
        };
      },
      partialize: (state) => ({
        usuarioId: state.usuarioId,
        notificaciones: state.notificaciones,
        preferencias: state.preferencias,
      }),
    }
  )
);

export const cargarHistorialNotificaciones = Promise.resolve()
  .then(() => useNotificacionesStore.persist.rehydrate())
  .catch(() => console.warn("No se pudo cargar el historial local de notificaciones."));
