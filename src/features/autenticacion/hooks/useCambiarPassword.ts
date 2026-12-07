import { validarFortalezaPassword } from "../utils/fortalezaPassword";
import { useState, useCallback } from "react";
import { useAuthStore } from "../store/authStore";
import { Alert } from "react-native";
import { authService } from "@/features/autenticacion/services/authService";
import { traducirErrorAuth } from "@/features/autenticacion/utils/erroresAuth";
import { useAsyncLock } from "@/shared/hooks/useAsyncLock";

export interface OpcionesCambiarPassword {
  onExito?: () => void;
  cerrarSesionAlTerminar?: boolean;
  enRecuperacion?: boolean;
  requierePasswordActual?: boolean;
}

export { validarFortalezaPassword } from "../utils/fortalezaPassword";

export function useCambiarPassword(opciones: OpcionesCambiarPassword = {}) {
  const logout = useAuthStore((s) => s.logout);
  const [cargando, setCargando] = useState(false);
  const { ejecutarSeguro } = useAsyncLock();

  const cambiarPassword = useCallback(
    async (nuevaPassword: string, confirmarPassword: string, passwordActual?: string): Promise<boolean> => {
      if (!nuevaPassword || !confirmarPassword) {
        Alert.alert("Campos incompletos", "Por favor completa todos los campos de contraseña.");
        return false;
      }

      if (nuevaPassword !== confirmarPassword) {
        Alert.alert("Las contraseñas no coinciden", "Verifica que ambas contraseñas escritas sean iguales.");
        return false;
      }

      if (opciones.requierePasswordActual && !passwordActual) {
        Alert.alert("Ingresa tu contraseña actual");
        return false;
      }

      if (passwordActual && passwordActual === nuevaPassword) {
        Alert.alert("Usa una contraseña diferente", "La nueva contraseña debe ser distinta de la actual.");
        return false;
      }

      const validacion = validarFortalezaPassword(nuevaPassword);
      if (!validacion.valida) {
        Alert.alert("Contraseña débil", validacion.mensaje);
        return false;
      }

      const resultado = await ejecutarSeguro(async () => {
        setCargando(true);
        const cuenta = useAuthStore.getState().userId;
        try {
          const sesion = await authService.obtenerSesionActiva();
          if (!sesion || sesion.user.id !== cuenta) throw new Error("No hay una sesión activa.");
          await authService.actualizarPassword(sesion, nuevaPassword, passwordActual, opciones.enRecuperacion);
          if (!await authService.sigueActiva(sesion)) return false;
          if (opciones.cerrarSesionAlTerminar || opciones.enRecuperacion) await logout();

          if (opciones.onExito) {
            opciones.onExito();
          } else {
            Alert.alert(
              "Contraseña actualizada",
              "Tu contraseña se actualizó correctamente."
            );
          }
          return true;
        } catch (error: unknown) {
          if (useAuthStore.getState().userId === cuenta) Alert.alert("Error al actualizar", traducirErrorAuth(error));
          return false;
        } finally {
          setCargando(false);
        }
      });

      return resultado ?? false;
    },
    [ejecutarSeguro, opciones, logout]
  );

  return {
    cargando,
    cambiarPassword,
    validarFortaleza: validarFortalezaPassword,
  };
}

export default useCambiarPassword;
