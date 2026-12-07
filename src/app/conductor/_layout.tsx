import { Ionicons } from "@expo/vector-icons";
import { StackActions, type NavigationState } from "@react-navigation/native";
import { Tabs, Redirect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "@/shared/api/supabase";
import { useRastreoConductor } from "@/features/conductores/hooks/use-rastreo-conductor";
import { useSeguirViajeAsignado } from "@/features/conductores/hooks/use-viaje-conductor";
import { obtenerEstadoConductor } from "@/features/conductores/services/conductorService";
import { useColoresConductor } from "@/features/conductores/theme/temaConductor";
import { useAlertaConductor } from "@/features/notificaciones/hooks/useAlertaConductor";
import { useUserId } from "@/features/autenticacion/hooks/useAuth";

export const unstable_settings = { initialRouteName: "inicio" };

export default function ConductorLayout() {
  const { c } = useColoresConductor();
  const insets = useSafeAreaInsets();
  const [verificando, setVerificando] = useState(true);
  const [esConductor, setEsConductor] = useState(false);
  const [autorizado, setAutorizado] = useState(false);
  const [errorRed, setErrorRed] = useState<string | null>(null);
  const userId = useUserId();
  // Cuenta que ya pasó la verificación: un corte de red posterior no la saca de su viaje
  const usuarioVerificado = useRef<string | null>(null);

  useAlertaConductor({
    habilitado: autorizado && !verificando,
    radioKm: 3,
  });
  useSeguirViajeAsignado(autorizado && esConductor && !verificando && !errorRed);
  useRastreoConductor(autorizado && esConductor && !verificando && !errorRed);

  const verificarAcceso = useCallback(async () => {
    setErrorRed(null);
    try {
      const { data, error: errorSesion } = await supabase.auth.getUser();
      if (errorSesion) throw errorSesion;
      const user = data.user;

      if (!user) {
        setEsConductor(false);
        setAutorizado(false);
        return;
      }

      const { data: perfil, error: errorPerfil } = await supabase
        .from("usuarios").select("rol, estado_cuenta").eq("id", user.id).maybeSingle();
      if (errorPerfil) throw errorPerfil;
      if (perfil?.rol !== "conductor" || perfil.estado_cuenta !== "activo") {
        setEsConductor(false);
        setAutorizado(false);
        return;
      }

      setEsConductor(true);

      const estado = await obtenerEstadoConductor(user.id);
      setAutorizado(estado === "aprobado");
      usuarioVerificado.current = estado === "aprobado" ? user.id : null;
    } catch (error) {
      const { data: sesion } = await supabase.auth.getSession();
      if (usuarioVerificado.current && sesion.session?.user.id === usuarioVerificado.current) return;
      setAutorizado(false);
      console.warn("Aviso verificando rol/estado de conductor:", error);
      setErrorRed("No se pudo conectar con el servidor para verificar tu cuenta. Comprueba tu red.");
    } finally {
      setVerificando(false);
    }
  }, []);

  // Se verifica al iniciar o al cambiar la sesión (sin reiniciar verificando en cada tab switch)
  useEffect(() => {
    let verificacionPendiente: ReturnType<typeof setTimeout> | undefined;
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (
        event === "INITIAL_SESSION" ||
        event === "SIGNED_IN" ||
        event === "USER_UPDATED" ||
        event === "SIGNED_OUT"
      ) {
        clearTimeout(verificacionPendiente);
        // Dejar que Auth libere el bloqueo de la sesión antes de consultar getUser.
        verificacionPendiente = setTimeout(() => void verificarAcceso(), 0);
      }
    });

    return () => {
      clearTimeout(verificacionPendiente);
      authListener.subscription.unsubscribe();
    };
  }, [verificarAcceso]);

  useEffect(() => {
    if (!userId) return;
    const canal = supabase.channel(`acceso-kyc:${userId}`)
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "conductores_perfil", filter: `usuario_id=eq.${userId}`,
      }, () => void verificarAcceso())
      .subscribe();
    return () => { void supabase.removeChannel(canal); };
  }, [userId, verificarAcceso]);

  if (verificando) {
    return (
      <View style={{
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: c.fondo,
      }}>
        <ActivityIndicator
          size="large"
          color={c.primario}
        />
      </View>
    );
  }

  if (errorRed) {
    return (
      <View style={{
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: c.fondo,
        padding: 24,
      }}>
        <Ionicons name="cloud-offline-outline" size={54} color={c.primario} />
        <Text style={{
          fontSize: 16,
          color: c.texto,
          textAlign: "center",
          marginTop: 16,
          marginBottom: 20,
          lineHeight: 22,
        }}>
          {errorRed}
        </Text>
        <Pressable
          onPress={() => {
            setVerificando(true);
            void verificarAcceso();
          }}
          style={{
            backgroundColor: c.primario,
            paddingHorizontal: 24,
            paddingVertical: 12,
            borderRadius: 8,
          }}
          accessibilityRole="button"
        >
          <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Reintentar conexión</Text>
        </Pressable>
      </View>
    );
  }

  if (!esConductor) {
    // Si no es conductor (ej. pasajero intentando entrar), redirige a su mapa
    return <Redirect href="/mapa" />;
  }

  if (!autorizado) {
    return <Redirect href="/(auth)/estado-solicitud" />;
  }

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primario,
        tabBarInactiveTintColor: c.textoSec,
        tabBarStyle: {
          backgroundColor: c.barra,
          borderTopColor: c.borde,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 60 + Math.max(insets.bottom, 10),
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 10),
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
        },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="inicio"
        options={{
          title: "Inicio",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "home" : "home-outline"}
              size={size}
              color={
                typeof color === "string"
                  ? color
                  : focused
                    ? c.primario
                    : c.textoSec
              }
            />
          ),
        }}
      />

      <Tabs.Screen
        name="solicitudes"
        options={{
          title: "Solicitudes",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={
                focused
                  ? "file-tray-full"
                  : "file-tray-full-outline"
              }
              size={size}
              color={
                typeof color === "string"
                  ? color
                  : focused
                    ? c.primario
                    : c.textoSec
              }
            />
          ),
        }}
      />

      <Tabs.Screen
        name="ganancias"
        options={{
          title: "Ganancias",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "wallet" : "wallet-outline"}
              size={size}
              color={
                typeof color === "string"
                  ? color
                  : focused
                    ? c.primario
                    : c.textoSec
              }
            />
          ),
        }}
      />

      <Tabs.Screen
        name="cuenta"
        listeners={({ navigation, route }) => ({
          tabPress: () => {
            const stack = (navigation.getState() as NavigationState).routes.find((item) => item.key === route.key)?.state;
            if (stack?.key && (stack.index ?? 0) > 0) {
              navigation.dispatch({ ...StackActions.popToTop(), target: stack.key });
            }
          },
        })}
        options={{
          popToTopOnBlur: true,
          title: "Cuenta",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "person" : "person-outline"}
              size={size}
              color={
                typeof color === "string"
                  ? color
                  : focused
                    ? c.primario
                    : c.textoSec
              }
            />
          ),
        }}
      />

      <Tabs.Screen
        name="billetera"
        options={{
          title: "Billetera",
          headerShown: false,

          // Ocultar el botón de la barra inferior,
          // pero mantener la pantalla accesible
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          tabBarStyle: {
            display: "none",
          },
        }}
      />

      <Tabs.Screen
        name="viaje-activo"
        options={{
          // En Expo Router 58, `href: null` oculta la pestaña Y redirige a Inicio al navegar a ella.
          // Con tabBarButton nulo solo se oculta el botón y la pantalla sigue siendo accesible.
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          headerShown: false,
          tabBarStyle: {
            display: "none",
          },
        }}
      />
    </Tabs>
  );
}
