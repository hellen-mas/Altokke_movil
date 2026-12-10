import { identidadSesion } from "../utils/recuperacion";
import { resolverPerfilAcceso } from "../utils/estadoPerfil";
import { esSesionRecuperacion, limpiarSesionRecuperacion, marcarSesionRecuperacion } from "../services/recuperacionSesion";
import { limpiarCachesGeocodificacion } from "@/features/viajes/services/geocodingService";
import { detenerRastreoSegundoPlano } from "@/features/conductores/services/rastreoGpsConductor";
import { useRegistroConductor } from "@/features/conductores/store/registroConductorStore";
import { eliminarTokenPush } from "@/features/notificaciones/services/pushTokenService";
import { useNotificacionesStore } from "@/features/notificaciones/store/notificacionesStore";
import { useRegistroPasajero } from "@/features/pasajeros/store/registroPasajeroStore";
import { useViajeStore } from "@/features/viajes/store/viajeStore";
import { queryClient } from "@/shared/api/queryClient";
import { supabase } from "@/shared/api/supabase";
import type { Session, User } from "@supabase/supabase-js";
import { create } from "zustand";

// Retira el token del dispositivo antes de cerrar la sesión.
// Si falla, el cierre de sesión continúa normalmente.
async function retirarTokenAntesDeCerrarSesion(
  usuarioId: string | null
): Promise<void> {
  if (!usuarioId) return;

  try {
    await eliminarTokenPush(usuarioId);
  } catch (error) {
    console.warn(
      "No se pudo retirar el token push del dispositivo:",
      error
    );
  }
}

type RolUsuario = "pasajero" | "conductor" | null;
export { type RolUsuario };

export interface EstadoAutenticacion {
  session: Session | null;
  user: User | null;
  userId: string | null;
  userRole: RolUsuario;
  overrideRole: RolUsuario;
  isAuthenticated: boolean;
  isLoading: boolean;
  recuperacionPendiente: boolean;
  login: (rol: RolUsuario) => void;
  logout: () => Promise<void>;
  setSession: (session: Session | null, rolConfirmado?: RolUsuario, enRecuperacion?: boolean) => void;
  init: () => () => void;
}

let usuarioCerrandoSesion: string | null = null;
let versionCierreSesion = 0;

export const useAuthStore = create<EstadoAutenticacion>((set, get) => ({
  session: null,
  user: null,
  userId: null,
  userRole: null,
  overrideRole: null,
  isAuthenticated: false,
  isLoading: true,
  recuperacionPendiente: false,

  setSession: (session, rolConfirmado, enRecuperacion = false) => {
    const user = session?.user ?? null;
    if (user && user.id === usuarioCerrandoSesion) return;
    const usuarioAnterior = get().userId;
    if (usuarioAnterior && usuarioAnterior !== user?.id) {
      limpiarCachesGeocodificacion();
      useRegistroPasajero.getState().clearRegistro();
      queryClient.removeQueries({ queryKey: ["identidad-dni"] });
    }
    const roleFromMeta = (user?.user_metadata?.rol as RolUsuario) ?? (user ? "pasajero" : null);
    const override = user && get().userId === user.id ? get().overrideRole : null;
    const userRole = enRecuperacion ? null : rolConfirmado === undefined ? override || roleFromMeta : rolConfirmado;
    useViajeStore.getState().cambiarCuenta(userRole === "pasajero" ? user?.id ?? null : null);
    set({
      session,
      user,
      userId: user?.id ?? null,
      userRole,
      overrideRole: override,
      isAuthenticated: Boolean(user),
      isLoading: false,
      recuperacionPendiente: enRecuperacion,
    });
  },

  login: (rol) => {
    const { userId, userRole, recuperacionPendiente } = get();
    if (recuperacionPendiente) return;
    const nuevoRol = rol || userRole;
    if (userId !== usuarioCerrandoSesion) {
      useViajeStore.getState().cambiarCuenta(nuevoRol === "pasajero" ? userId : null);
    }
    set({ overrideRole: rol, userRole: nuevoRol });
  },

  logout: async () => {
    // Conservamos el ID antes de limpiar el estado
    const usuarioId = get().userId;
    if (usuarioId && usuarioCerrandoSesion === usuarioId) return;
    const cierre = ++versionCierreSesion;
    usuarioCerrandoSesion = usuarioId;
    useViajeStore.getState().cambiarCuenta(null);
    const sigueCerrando = () => {
      const cuentaActual = get().userId;
      return cierre === versionCierreSesion && (cuentaActual === null || cuentaActual === usuarioId);
    };

    try {
      // 1. Retirar únicamente el token de este dispositivo
      await retirarTokenAntesDeCerrarSesion(usuarioId);
      if (!sigueCerrando()) return;

      // 2. Detener cualquier rastreo GPS activo en segundo plano
      try {
        await detenerRastreoSegundoPlano();
      } catch (e) {
        console.warn("Aviso al detener rastreo GPS en logout:", e);
      }

      // 3. Cerrar solamente la sesión de este dispositivo
      if (!sigueCerrando()) return;
      const { error } = await supabase.auth.signOut({ scope: "local" });

      if (error) {
        console.warn("Aviso al cerrar sesión en Supabase", error.message);
      }
    } catch (error: unknown) {
      console.warn("Error al cerrar sesión en Supabase", error);
    } finally {
      if (cierre === versionCierreSesion) usuarioCerrandoSesion = null;
      if (sigueCerrando()) {
        try {
          useNotificacionesStore.getState().limpiarNotificaciones();
          useRegistroConductor.getState().limpiarFormulario();
          useRegistroPasajero.getState().clearRegistro();
        } catch (e) {
          console.warn("Aviso limpiando stores en logout:", e);
        }

        try {
          queryClient.clear();
        } catch (e) {
          console.warn("Aviso limpiando queryClient en logout:", e);
        }
        get().setSession(null);
      }
    }
  },

  init: () => {
    let activo = true;
    let revision = 0;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((evento, ses) => {
      if (ses?.user && usuarioCerrandoSesion && ses.user.id !== usuarioCerrandoSesion) {
        usuarioCerrandoSesion = null;
        versionCierreSesion++;
      }
      const revisionActual = ++revision;
      const cierre = versionCierreSesion;
      const verificacionVigente = () => activo && revisionActual === revision && cierre === versionCierreSesion;

      if (!ses?.user) {
        const anterior = get().session;
        if (evento === "SIGNED_OUT" && anterior) void limpiarSesionRecuperacion(anterior).catch(() => {});
        get().setSession(null);
        return;
      }
      if (ses.user.id === usuarioCerrandoSesion) return;
      if (evento === "PASSWORD_RECOVERY") {
        get().setSession(ses, null, true);
        void marcarSesionRecuperacion(ses).catch(() => {});
        return;
      }

      const anterior = get().session;
      const identidad = identidadSesion(ses);
      const mismaSesionActiva = Boolean(anterior && identidad && identidadSesion(anterior) === identidad &&
        get().isAuthenticated && get().userRole && !get().recuperacionPendiente);

      if (mismaSesionActiva) {
        get().setSession(ses, get().userRole);
      } else {
        if (get().userId !== ses.user.id) useViajeStore.getState().cambiarCuenta(null);
        set({
          isLoading: true,
          isAuthenticated: false,
        });
      }

      // La consulta se ejecuta fuera del callback de Supabase Auth
      // para evitar bloqueos con operaciones asíncronas.
      setTimeout(() => {
        const verificarCuenta = async () => {
          if (!verificacionVigente()) return;
          try {
            if (await esSesionRecuperacion(ses)) {
              if (verificacionVigente()) get().setSession(ses, null, true);
              return;
            }
            if (!verificacionVigente()) return;
            const { data: usuario, error } = await supabase
              .from("usuarios")
              .select("estado_cuenta, rol, dni")
              .eq("id", ses.user.id)
              .maybeSingle();

            if (!verificacionVigente()) return;

            if (error) {
              if (!mismaSesionActiva) get().setSession(null);
              return;
            }

            if (!usuario) {
              get().setSession(ses, null);
              return;
            }

            if (usuario.estado_cuenta !== "activo") {
              // Retirar el token antes de cerrar la sesión
              await retirarTokenAntesDeCerrarSesion(ses.user.id);
              if (!verificacionVigente()) return;
              
              get().setSession(null);

              await supabase.auth.signOut({
                scope: "local",
              });

              return;
            }

            // Solo una cuenta activa obtiene acceso a la app.
            const perfil = resolverPerfilAcceso(usuario, null);
            get().setSession(ses, perfil.tipo === "valido" ? perfil.rol : null);
          } catch (error) {
            if (!verificacionVigente()) return;

            console.warn(
              "Error verificando la cuenta (preservando sesion local ante caida de red):",
              error
            );

            if (!mismaSesionActiva) get().setSession(null);
          }
        };

        void verificarCuenta();
      }, 0);
    });

    return () => {
      activo = false;
      revision++;
      subscription.unsubscribe();
    };
  },
}));
