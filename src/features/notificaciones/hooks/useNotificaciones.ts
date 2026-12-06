import { useAuth, useUserId } from "@/features/autenticacion/hooks/useAuth";
import { suscribirseAViajesDelPasajero } from "@/features/notificaciones/services/notificacionesService";
import { cargarHistorialNotificaciones, useNotificacionesStore } from "@/features/notificaciones/store/notificacionesStore";
import { PREFERENCIAS_POR_DEFECTO, type NotificacionItem, type PreferenciasNotificaciones } from "@/features/notificaciones/types/notificaciones";
import { Alert } from "react-native";
import { useAuthStore } from "@/features/autenticacion/store/authStore";
import { useEffect } from "react";
import { useShallow } from "zustand/react/shallow";

const NOTIFICACIONES_VACIAS: NotificacionItem[] = [];

export function useSincronizarNotificaciones() {
  const { userId, isAuthenticated, userRole } = useAuth();

  useEffect(() => {
    if (!userId || !isAuthenticated || userRole !== "pasajero") return;
    const cuentaActual = () => useAuthStore.getState().userId === userId;
    const activar = () => {
      if (cuentaActual()) useNotificacionesStore.getState().activarCuenta(userId);
    };
    let activo = true;
    let cancelarSuscripcion: (() => void) | undefined;
    void cargarHistorialNotificaciones.then(() => {
      if (!activo || !cuentaActual()) return;
      activar();
      cancelarSuscripcion = suscribirseAViajesDelPasajero(userId, (viajeId, estado) => {
        if (activo && cuentaActual()) useNotificacionesStore.getState().procesarEstadoViaje(viajeId, estado);
      });
    });
    return () => {
      activo = false;
      cancelarSuscripcion?.();
    };
  }, [isAuthenticated, userId, userRole]);
}

// Acceso a las notificaciones con selectores: solo redibuja si cambia lo que se usa.
export function useNotificaciones() {
  const userId = useUserId();

  const { actualizarPreferencia, ...estado } = useNotificacionesStore(
    useShallow((s) => ({
      notificaciones: userId && s.usuarioId === userId ? s.notificaciones : NOTIFICACIONES_VACIAS,
      cargando: s.cargando,
      preferencias: userId && s.usuarioId === userId ? s.preferencias : PREFERENCIAS_POR_DEFECTO,
      marcarComoLeida: s.marcarComoLeida,
      marcarTodasLeidas: s.marcarTodasLeidas,
      eliminarNotificacion: s.eliminarNotificacion,
      procesarEstadoViaje: s.procesarEstadoViaje,
      usuarioId: s.usuarioId,
      actualizarPreferencia: s.actualizarPreferencia,
    }))
  );

  const hayNoLeidas = estado.notificaciones.some((item) => !item.leida);

  return {
    ...estado,
    hayNoLeidas,
    procesarEstadoViaje: (...args: Parameters<typeof estado.procesarEstadoViaje>) => {
      if (userId && useAuthStore.getState().userId === userId &&
          useNotificacionesStore.getState().usuarioId === userId) {
        estado.procesarEstadoViaje(...args);
      }
    },
    actualizarPreferencia: async (clave: keyof PreferenciasNotificaciones, valor: boolean) => {
      try {
        await actualizarPreferencia(clave, valor, userId);
      } catch {
        Alert.alert("No se guardó el cambio", "Revisa tu conexión y vuelve a intentarlo.");
      }
    },
  };
}