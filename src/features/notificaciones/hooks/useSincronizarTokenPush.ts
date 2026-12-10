
import { useEffect } from "react";
import { Platform } from "react-native";
import { isRunningInExpoGo } from "expo";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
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
      !Device.isDevice ||
      !isAuthenticated ||
      !userId ||
      (Platform.OS !== "android" && Platform.OS !== "ios") ||
      Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
      isRunningInExpoGo()
    ) {
      return;
    }

    let activo = true;
    let suscripcion: Notifications.EventSubscription | null = null;
    try {
      suscripcion = Notifications.addPushTokenListener(
        (tokenNativo) => {
          if (!activo) return;
          void actualizarTokenPushDesdeTokenNativo(userId, tokenNativo).catch(() => {
            console.warn("No se pudo actualizar el registro de notificaciones.");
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
