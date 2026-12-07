import { useState, useCallback } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import { limitesOtp } from "../utils/recuperacion";
import { authService } from "@/features/autenticacion/services/authService";
import { traducirErrorAuth } from "@/features/autenticacion/utils/erroresAuth";
import type { TipoDatosRecuperar } from "@/features/autenticacion/utils/validacionesAuth";
import { useAsyncLock } from "@/shared/hooks/useAsyncLock";

interface OpcionesRecuperarPassword {
  email?: string | null;
  onCodigoEnviado?: (email: string) => void;
}

export function useRecuperarPassword({
  email,
  onCodigoEnviado,
}: OpcionesRecuperarPassword = {}) {
  const [loading, setLoading] = useState(false);
  const { ejecutarSeguro } = useAsyncLock();

  const solicitarCodigo = useCallback(
    async (datos?: TipoDatosRecuperar) => {
      const normalizado = (email || datos?.correo || "").trim().toLowerCase();

      if (!normalizado) {
        Alert.alert(
          "Correo no disponible",
          "No encontramos un correo electrónico asociado a tu cuenta."
        );
        return;
      }

      const continuar = () => {
        if (onCodigoEnviado) onCodigoEnviado(normalizado);
        else router.push({ pathname: "/recuperar-cuenta/verificar-codigo", params: { email: normalizado } });
      };
      const estado = limitesOtp.estado(normalizado);
      if (estado.segundos || estado.bloqueo) {
        continuar();
        return;
      }

      await ejecutarSeguro(async () => {
        setLoading(true);
        try {
          await authService.solicitarRecuperacionPassword(normalizado);
          continuar();
      } catch (error: unknown) {
        Alert.alert("Error al enviar código", traducirErrorAuth(error));
      } finally {
        setLoading(false);
      }
    });
  }, [ejecutarSeguro, email, onCodigoEnviado]);

  return {
    loading,
    solicitarCodigo,
  };
}

export default useRecuperarPassword;
