
import { useEffect } from "react";
import { Platform } from "react-native";
import { isRunningInExpoGo } from "expo";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";

import { useAuth } from "@/features/autenticacion/hooks/useAuth";

import {
  actualizarTokenPushDesdeTokenNativo,
} from "@/features/notificaciones/services/pushTokenService";

export function useSincronizarTokenPush() {
  const { userId, isAuthenticated } = useAuth();

  useEffect(() => {
    // expo-notifications eliminó push remotas en Expo Go Android desde SDK 53;
    // usar isRunningInExpoGo() evita que addPushTokenListener lance error en render.
    if (
      !isAuthenticated ||
      !userId ||
      (Platform.OS !== "android" && Platform.OS !== "ios") ||
      Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
      isRunningInExpoGo()
    ) {
      return;
    }

    let activo = true;
    let procesando = false;

    let suscripcion: Notifications.EventSubscription | null = null;
    try {
      suscripcion = Notifications.addPushTokenListener(
        (tokenNativo) => {
          if (!activo || procesando) return;

          procesando = true;

          void actualizarTokenPushDesdeTokenNativo(
            userId,
            tokenNativo
          )
            .then(() => {
              console.info(
                "Expo Push Token actualizado correctamente."
              );
            })
            .catch((error) => {
              console.warn(
                "No se pudo actualizar el Expo Push Token:",
                error
              );
            })
            .finally(() => {
              procesando = false;
            });
        }
      );
    } catch (error) {
      console.warn(
        "No se pudo suscribir a cambios del token push en este entorno:",
        error
      );
      return;
    }

    return () => {
      activo = false;
      suscripcion?.remove();
    };
  }, [isAuthenticated, userId]);
}
