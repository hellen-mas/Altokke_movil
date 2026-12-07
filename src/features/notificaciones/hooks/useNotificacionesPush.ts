
import { useEffect } from "react";
import { router, useRootNavigationState } from "expo-router";
import * as Notifications from "expo-notifications";

import { useAuth } from "@/features/autenticacion/hooks/useAuth";

import {
  registrarTokenPush,
} from "@/features/notificaciones/services/pushTokenService";

import {
  obtenerIdViajeNotificacion, obtenerRutaNotificacion,
} from "@/features/notificaciones/services/navegacionNotificaciones";

import { viajeService } from "@/features/viajes/services/viajeService";
import { conductorService } from "@/features/conductores/services/conductorService";

const respuestasProcesadas = new Set<string>();

export function useNotificacionesPush() {
  const { userId, userRole, isAuthenticated, isLoading } = useAuth();
  const navegacionLista = Boolean(useRootNavigationState()?.key);

  useEffect(() => {
    if (
      isLoading || !navegacionLista || !isAuthenticated ||
      !userId ||
      (userRole !== "conductor" && userRole !== "pasajero")
    ) {
      return;
    }

    let activo = true;
    const consulta = new AbortController();

    void registrarTokenPush(userId).catch(() => {
      console.warn("No se pudo registrar el dispositivo para notificaciones.");
    });

    const pendientes = new Set<string>();
    const procesarRespuesta = async (respuesta: Notifications.NotificationResponse) => {
      const { identifier, content } = respuesta.notification.request;
      if (!activo || pendientes.has(identifier) || respuestasProcesadas.has(identifier)) return;
      pendientes.add(identifier);
      try {
        let viajeActivoId: string | undefined;
        if (obtenerIdViajeNotificacion(content.data)) {
          try {
            const viaje = userRole === "conductor"
              ? await conductorService.obtenerViajeActivoConductor(userId)
              : await viajeService.obtenerViajeActivoPasajero(userId, consulta.signal);
            viajeActivoId = viaje?.id;
          } catch {
            // La resolución cae en una pantalla segura cuando no se confirma el viaje.
          }
        }
        if (!activo) return;
        const ruta = obtenerRutaNotificacion(content.data, userRole, viajeActivoId);
        if (ruta) router.push(ruta);
        respuestasProcesadas.add(identifier);
        if (respuestasProcesadas.size > 100) {
          const primero = respuestasProcesadas.values().next().value;
          if (primero) respuestasProcesadas.delete(primero);
        }
        const ultima = await Notifications.getLastNotificationResponseAsync();
        if (activo && ultima?.notification.request.identifier === identifier) {
          await Notifications.clearLastNotificationResponseAsync();
        }
      } catch {
        console.warn("No se pudo abrir la notificación.");
      } finally {
        pendientes.delete(identifier);
      }
    };

    // Detectar cuando el usuario pulsa una notificación.
    const respuestaSub =
      Notifications.addNotificationResponseReceivedListener(
        (respuesta) => { void procesarRespuesta(respuesta); }
      );

    // Recuperar la notificación que abrió la aplicación.
    void Notifications.getLastNotificationResponseAsync()
      .then((respuesta) => {
        if (!activo || !respuesta) return;

        return procesarRespuesta(respuesta);
      })
      .catch((error) => {
        console.warn(
          "No se pudo recuperar la última notificación:",
          error
        );
      });

    return () => {
      activo = false;
      consulta.abort();
      respuestaSub.remove();
    };
  }, [isAuthenticated, isLoading, navegacionLista, userRole, userId]);
}
