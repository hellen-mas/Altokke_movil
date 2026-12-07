import { supabase } from "@/shared/api/supabase";
import { subirFotoAvatar } from "@/shared/utils/avatar";
import type { Session } from "@supabase/supabase-js";
import { correoRecuperacion, identidadSesion, limitesOtp } from "../utils/recuperacion";
import { esSesionRecuperacion, marcarSesionRecuperacion } from "./recuperacionSesion";
import { ErrorCuenta, normalizarTelefonoPeruano } from "../utils/estadoPerfil";
import { esTelefonoValido, esDNIValido } from "@/shared/utils/validaciones";
import * as AppleAuthentication from "expo-apple-authentication";
import { loginConGoogleOAuth } from "@/features/autenticacion/services/googleAuthService";

export interface RegistroPasajeroInput {
  correo: string;
  contrasena: string;
  nombres: string;
  apellidos: string;
  telefono: string;
  dni: string;
  fechaNacimiento: string;
  notificaciones: boolean;
  ubicacion: boolean;
  promociones: boolean;
  fotoPerfil?: string | null;
  fotoBase64?: string | null;
}

export type PerfilOAuthInput = Omit<RegistroPasajeroInput, "correo" | "contrasena">;

const peticionesOtp = new Set<string>();

const cleanEmail = (correo: string) => (correo || "").trim().toLowerCase();

const extraerMetadata = (d: PerfilOAuthInput) => ({
  nombre: d.nombres,
  apellidos: d.apellidos,
  telefono: d.telefono,
  dni: d.dni,
  fecha_nacimiento: d.fechaNacimiento,
  notificaciones: d.notificaciones,
  ubicacion: d.ubicacion,
  promociones: d.promociones,
  rol: "pasajero",
});


export type EstadoCuentaResultado = "activo" | "perfil_incompleto";

const comprobarEstadoCuenta = async (usuarioId: string): Promise<EstadoCuentaResultado> => {
  const { data: perfil, error } = await supabase
    .from("usuarios")
    .select("estado_cuenta")
    .eq("id", usuarioId)
    .maybeSingle();

  if (error) {
    throw new ErrorCuenta("No pudimos comprobar tu cuenta. Inténtalo de nuevo.");
  }

  // Si el usuario autenticado por OAuth todavía no tiene fila en public.usuarios,
  // NO se ejecuta signOut(): se retorna 'perfil_incompleto' para permitir completar onboarding
  if (!perfil) {
    return "perfil_incompleto";
  }

  if (perfil.estado_cuenta !== "activo") {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id === usuarioId) await supabase.auth.signOut({ scope: "local" });

    switch (perfil.estado_cuenta) {
      case "eliminada":
        throw new ErrorCuenta("Esta cuenta ya no está disponible.");

      case "suspendido":
        throw new ErrorCuenta(
          "Tu cuenta ha sido suspendida. Contacta con soporte de Altokke."
        );

      case "desactivado":
        throw new ErrorCuenta(
          "Tu cuenta está desactivada. Contacta con soporte para solicitar su reactivación."
        );

      default:
        throw new ErrorCuenta("Tu cuenta no está disponible.");
    }
  }

  return "activo";
};

function validarIdentidadPasajero<T extends PerfilOAuthInput>(datos: T): T {
  const telefono = normalizarTelefonoPeruano(datos.telefono);
  if (!esTelefonoValido(telefono)) throw new ErrorCuenta("Ingresa un teléfono peruano de 9 dígitos que empiece en 9.");
  if (!esDNIValido(datos.dni)) throw new ErrorCuenta("El DNI debe tener 8 dígitos.");
  return { ...datos, telefono };
}

export const authService = {
  async obtenerSesionActiva() {
    const { data, error } = await supabase.auth.getSession();

    if (error) throw error;

    return data.session;
  },

  async loginConPassword(email: string, contrasena: string) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail(email),
      password: contrasena,
    });
    if (error) throw error;

    if (!data.user) throw new Error("No se pudo obtener el usuario.");

    await comprobarEstadoCuenta(data.user.id);
    return data.user;
  },

  async loginConGoogle() {
    const usuarioGoogle = await loginConGoogleOAuth();
    if (!usuarioGoogle) return null;

    await comprobarEstadoCuenta(usuarioGoogle.id);

    return usuarioGoogle;
  },

  async loginConApple() {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });

    if (!credential.identityToken) {
      throw new Error("No se obtuvo el token de identidad de Apple.");
    }

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: credential.identityToken,
    });

    if (error) throw error;
    if (!data.user) throw new Error("No se pudo obtener el usuario de Apple.");

    await comprobarEstadoCuenta(data.user.id);

    return data.user;
  },

  async registrarPasajero(datos: RegistroPasajeroInput) {
    datos = validarIdentidadPasajero(datos);
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail(datos.correo),
      password: datos.contrasena,
      options: { data: extraerMetadata(datos) },
    });
    if (error) throw error;
    let avatarExitoso = !datos.fotoPerfil;
    let errorAvatar: string | undefined;

    if (data.session?.user.id && datos.fotoPerfil) {
      const resultado = await subirFotoAvatar(
        datos.fotoPerfil,
        data.session.user.id,
        datos.fotoBase64 || undefined
      ).catch(() => ({ ok: false, error: "No se pudo guardar la fotografía." }));

      avatarExitoso = resultado.ok;

      if (!resultado.ok) {
        errorAvatar =
          resultado.error ||
          "No se pudo guardar la fotografía de perfil.";
      }
    } else if (datos.fotoPerfil) {
      avatarExitoso = false;
      errorAvatar = "Podrás agregar la fotografía al iniciar sesión.";
    }
    return {
      ...data,
      usuario: data.user,
      avatarExitoso,
      errorAvatar,
    };
  },

  async actualizarPerfilOAuth(userId: string, datos: PerfilOAuthInput) {
    datos = validarIdentidadPasajero(datos);
    const sesion = await this.obtenerSesionActiva();
    if (!sesion || sesion.user.id !== userId || await esSesionRecuperacion(sesion) || !await this.sigueActiva(sesion)) {
      throw new ErrorCuenta("Verifica tu sesión antes de completar el perfil.");
    }
    const { error: errorPerfil } = await supabase.rpc("completar_perfil_oauth", {
      p_rol: "pasajero",
      p_nombre: datos.nombres,
      p_apellidos: datos.apellidos,
      p_telefono: datos.telefono,
      p_dni: datos.dni,
      p_fecha_nacimiento: datos.fechaNacimiento,
    });
    if (errorPerfil) throw errorPerfil;
    if (!await this.sigueActiva(sesion)) return { perfilSincronizado: false, avatarExitoso: false };

    const { error } = await supabase.auth.updateUser({ data: extraerMetadata(datos) });
    let avatarExitoso = !datos.fotoPerfil;
    let errorAvatar: string | undefined;

    if (datos.fotoPerfil && await this.sigueActiva(sesion)) {
      const resultado = await subirFotoAvatar(
        datos.fotoPerfil,
        userId,
        datos.fotoBase64 || undefined
      ).catch(() => ({ ok: false, error: "No se pudo guardar la fotografía." }));

      avatarExitoso = resultado.ok;

      if (!resultado.ok) {
        errorAvatar =
          resultado.error ||
          "No se pudo actualizar la fotografía.";
      }
    }

    return {
      perfilSincronizado: !error,
      avatarExitoso,
      errorAvatar,
    };
  },

  async solicitarRecuperacionPassword(email: string) {
    const correo = correoRecuperacion(email);
    const estado = limitesOtp.estado(correo);
    if (!correo || estado.bloqueo || estado.segundos || peticionesOtp.has(correo)) {
      throw new ErrorCuenta("Espera antes de solicitar un nuevo código.");
    }
    peticionesOtp.add(correo);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(correo);
      if (error) throw error;
      limitesOtp.registrarEnvio(correo);
    } finally {
      peticionesOtp.delete(correo);
    }
  },

  async verificarCodigoRecuperacion(email: string, codigo: string) {
    const { data, error } = await supabase.auth.verifyOtp({
      email: cleanEmail(email),
      token: codigo.trim(),
      type: "recovery",
    });
    if (error) throw error;
    if (!data.session || cleanEmail(data.session.user.email || "") !== cleanEmail(email)) {
      throw new ErrorCuenta("El código no inició una sesión para esta cuenta.");
    }
    await marcarSesionRecuperacion(data.session);
    limitesOtp.completar(email);
  },

  async actualizarPassword(sesion: Session, nuevaPassword: string, passwordActual?: string, enRecuperacion = false) {
    if ((await esSesionRecuperacion(sesion)) !== enRecuperacion || !await this.sigueActiva(sesion)) {
      throw new ErrorCuenta("Verifica tu sesión antes de cambiar la contraseña.");
    }
    const { error } = await supabase.auth.updateUser({
      password: nuevaPassword,
      ...(passwordActual ? { current_password: passwordActual } : {}),
    });
    if (error) throw error;
  },

  async sigueActiva(esperada: Session): Promise<boolean> {
    const actual = await this.obtenerSesionActiva();
    const identidad = identidadSesion(esperada);
    return Boolean(actual && identidad && identidadSesion(actual) === identidad);
  },

  async tieneSesionActiva(): Promise<boolean> {
    const { data, error } = await supabase.auth.getSession();

    if (error) throw new ErrorCuenta("No pudimos verificar tu sesión. Inténtalo de nuevo.");
    if (!data.session?.user) {
      return false;
    }

    if (await esSesionRecuperacion(data.session)) throw new ErrorCuenta("Completa o cancela la recuperación primero.");
    await comprobarEstadoCuenta(data.session.user.id);

    return true;
  },

  async obtenerUsuarioActual() {
    const { data: { user } } = await supabase.auth.getUser();
    return user;
  },
  
  async eliminarMiCuenta(cerrarSesion = true): Promise<void> {
    const { data, error } = await supabase.functions.invoke(
      "finalizar-eliminacion-cuenta",
      { body: {} }
    );

    if (error) {
      let mensaje = "No se pudo completar la eliminación de la cuenta.";

      if (error.context instanceof Response) {
        try {
          const detalle = await error.context.clone().json();
          mensaje = detalle.error || detalle.message || mensaje;
        } catch {
          mensaje = error.message;
        }
      } else {
        mensaje = error.message;
      }

      throw new Error(mensaje);
    }

    if (!data?.ok) {
      throw new Error(
        data?.error || "No se pudo completar la eliminación de la cuenta."
      );
    }

    if (cerrarSesion) await supabase.auth.signOut({ scope: "local" });
  },

  async cerrarSesion() {
    await supabase.auth.signOut();
  },


};
