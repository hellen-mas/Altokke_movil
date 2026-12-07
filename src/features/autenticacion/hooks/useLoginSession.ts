import { useState, useRef, useCallback, useEffect } from "react";
import { Alert, Keyboard } from "react-native";
import { router } from "expo-router";
import { supabase } from "@/shared/api/supabase";
import { useAuthStore } from "../store/authStore";
import { esSesionRecuperacion } from "../services/recuperacionSesion";
import { resolverPerfilAcceso } from "../utils/estadoPerfil";
import type { User } from "@supabase/supabase-js";
import { authService } from "@/features/autenticacion/services/authService";
import { obtenerDestinoInicialConductor } from "@/features/conductores/services/estadoSolicitudService";
import { traducirErrorAuth } from "@/features/autenticacion/utils/erroresAuth";
import { TipoDatosLogin } from "@/features/autenticacion/utils/validacionesAuth";

export function useLoginSession() {
  const [loading, setLoading] = useState(false);
  const setSession = useAuthStore((s) => s.setSession);
  const bloqueoEnvioRef = useRef(false);
  const recuperacion = useAuthStore((s) => s.recuperacionPendiente);
  useEffect(() => {
    if (recuperacion) router.replace("/recuperar-cuenta/nueva-contrasena");
  }, [recuperacion]);

  const procesarSesionUsuario = useCallback(async function procesarSesionUsuario(user: User): Promise<void> {
    const sesion = await authService.obtenerSesionActiva();
    if (!sesion || sesion.user.id !== user.id || await esSesionRecuperacion(sesion)) return;
    const { data: perfil, error } = await supabase.from("usuarios").select("rol, dni, estado_cuenta").eq("id", user.id).maybeSingle();
    if (!await authService.sigueActiva(sesion)) return;
    const verificacion = resolverPerfilAcceso(perfil, error);
    if (verificacion.tipo === "error") {
      Alert.alert("No pudimos verificar tu perfil", "Revisa tu conexión e inténtalo de nuevo.", [
        { text: "Cancelar", style: "cancel" },
        { text: "Reintentar", onPress: async () => {
          if (bloqueoEnvioRef.current) return;
          bloqueoEnvioRef.current = true;
          setLoading(true);
          try {
            if (await authService.sigueActiva(sesion)) await procesarSesionUsuario(user);
          } catch (error) {
            Alert.alert("Inicio de sesión", traducirErrorAuth(error));
          } finally {
            bloqueoEnvioRef.current = false;
            setLoading(false);
          }
        } },
      ]);
      return;
    }
    if (perfil && perfil.estado_cuenta !== "activo") {
      await authService.tieneSesionActiva();
      return;
    }
    if (verificacion.tipo === "incompleto") {
      Alert.alert("Completa tu registro", "Selecciona el tipo de cuenta para continuar.", [
        { text: "Continuar", onPress: () => void authService.obtenerSesionActiva().then((sesion) => {
          if (sesion?.user.id === user.id && !useAuthStore.getState().recuperacionPendiente) router.replace("/crear-cuenta");
        }).catch(() => Alert.alert("No pudimos verificar tu sesión", "Inténtalo de nuevo.")) },
      ]);
      return;
    }
    const { rol } = verificacion;
    setSession(sesion, rol);

    if (rol === "conductor") {
      const destino = await obtenerDestinoInicialConductor(user.id);
      if (await authService.sigueActiva(sesion)) router.replace(destino);
      return;
    }

    router.replace("/mapa");
  }, [setSession]);

  const ejecutarAutenticacion = useCallback(async (accion: () => Promise<User | null>) => {
    // Cerrojo contra toques repetidos o envíos en paralelo
    if (bloqueoEnvioRef.current || loading) return;

    bloqueoEnvioRef.current = true;
    Keyboard.dismiss();
    setLoading(true);

    try {
      const sesion = await authService.obtenerSesionActiva();
      if (sesion && await esSesionRecuperacion(sesion)) {
        router.replace("/recuperar-cuenta/nueva-contrasena");
        return;
      }
      const user = await accion();
      if (user) {
        await procesarSesionUsuario(user);
      }
    } catch (err: unknown) {
      Alert.alert(
        "Inicio de sesión",
        traducirErrorAuth(err, "Comprueba tus datos e inténtalo nuevamente.")
      );
    } finally {
      bloqueoEnvioRef.current = false;
      setLoading(false);
    }
  }, [loading, procesarSesionUsuario]);

  const iniciarSesionCorreo = useCallback((datos: TipoDatosLogin) => {
    return ejecutarAutenticacion(() =>
      authService.loginConPassword(datos.correo, datos.contrasena)
    );
  }, [ejecutarAutenticacion]);

  const iniciarSesionGoogle = useCallback(() => {
    return ejecutarAutenticacion(() => authService.loginConGoogle());
  }, [ejecutarAutenticacion]);

  const iniciarSesionApple = useCallback(() => {
    return ejecutarAutenticacion(() => authService.loginConApple());
  }, [ejecutarAutenticacion]);

  return {
    loading,
    iniciarSesionCorreo,
    iniciarSesionGoogle,
    iniciarSesionApple,
  };
}

export default useLoginSession;
