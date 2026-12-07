import { useEffect, useRef, useState } from "react";
import { Alert, AppState } from "react-native";
import { router } from "expo-router";
import { authService } from "@/features/autenticacion/services/authService";
import { traducirErrorAuth } from "@/features/autenticacion/utils/erroresAuth";
import { correoRecuperacion, limitesOtp } from "../utils/recuperacion";

interface OpcionesVerificarOtp {
  email?: string;
  onExito?: () => void;
}

export function useVerificarOtp({ email, onExito }: OpcionesVerificarOtp = {}) {
  const correo = correoRecuperacion(email);
  const [codigo, setCodigo] = useState("");
  const [accion, setAccion] = useState<"verificar" | "reenviar" | null>(null);
  const [, actualizarReloj] = useState(0);
  const cerrojo = useRef(false);
  const revision = useRef(0);
  const estado = limitesOtp.estado(correo);

  useEffect(() => {
    const generacion = ++revision.current;
    const actualizar = () => actualizarReloj((turno) => turno + 1);
    const suscripcion = AppState.addEventListener("change", (estado) => {
      if (estado === "active") actualizar();
    });
    const intervalo = setInterval(actualizar, 1000);
    return () => {
      revision.current = generacion + 1;
      clearInterval(intervalo);
      suscripcion.remove();
    };
  }, [correo]);

  async function actuar(tipo: "verificar" | "reenviar") {
    if (cerrojo.current || !correo) return;
    const vigente = limitesOtp.estado(correo);
    if (vigente.bloqueo || (tipo === "reenviar" && vigente.segundos)) return;
    if (tipo === "verificar" && !/^\d{6}$/.test(codigo.trim())) {
      Alert.alert("Código incompleto", "Ingresa los 6 dígitos del código.");
      return;
    }

    const turno = revision.current;
    cerrojo.current = true;
    setAccion(tipo);
    try {
      if (tipo === "reenviar") {
        await authService.solicitarRecuperacionPassword(correo);
        if (turno === revision.current) Alert.alert("Código reenviado", "Revisa tu correo.");
      } else {
        await authService.verificarCodigoRecuperacion(correo, codigo);
        if (turno !== revision.current) return;
        if (onExito) onExito();
        else router.push("/recuperar-cuenta/nueva-contrasena");
      }
    } catch (error) {
      if (tipo === "verificar" && error && typeof error === "object" && "code" in error &&
          (error.code === "otp_expired" || error.code === "invalid_otp")) limitesOtp.registrarFallo(correo);
      if (turno === revision.current) Alert.alert(
        tipo === "reenviar" ? "No pudimos reenviar el código" : "No pudimos verificar el código",
        traducirErrorAuth(error),
      );
    } finally {
      cerrojo.current = false;
      if (turno === revision.current) setAccion(null);
    }
  }

  return {
    codigo,
    setCodigo,
    loading: accion === "verificar",
    reenviando: accion === "reenviar",
    intentosRestantes: estado.restantes,
    bloqueado: estado.bloqueo > 0,
    segundos: estado.segundos,
    activo: estado.segundos > 0,
    verificarCodigo: () => actuar("verificar"),
    reenviarCodigo: () => actuar("reenviar"),
  };
}
