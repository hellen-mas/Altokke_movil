import { useAuthStore } from "@/features/autenticacion/store/authStore";
import { AnimatedSplashOverlay } from "@/shared/components/animated/animated-icon";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import {
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_700Bold,
  useFonts,
} from "@expo-google-fonts/outfit";
import { DarkTheme, DefaultTheme, Slot, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import NetInfo from "@react-native-community/netinfo";
import { focusManager, onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/shared/api/queryClient";
import { obtenerConectividad } from "@/shared/hooks/useNetworkStatus";
import { AppState, Platform, StatusBar } from "react-native";
import "@/features/notificaciones/services/configuracionNotificaciones";
import { useSincronizarTokenPush } from "@/features/notificaciones/hooks/useSincronizarTokenPush";
import { useNotificacionesStore } from "@/features/notificaciones/store/notificacionesStore";
import { useNotificacionesPush } from "@/features/notificaciones/hooks/useNotificacionesPush";

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((estado) => {
    const conectado = obtenerConectividad(estado);
    if (conectado !== null) setOnline(conectado);
  })
);

SplashScreen.preventAutoHideAsync();

function NotificacionesGlobales() {
  useNotificacionesPush();
  useSincronizarTokenPush();

  return null;
}

export default function TabLayout() {
  const { esOscuro } = useAltokkeTheme();
  const [fontsLoaded, fontError] = useFonts({
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_700Bold,
  });

  useEffect(() => {
    const detenerEscuchaAuth = useAuthStore.getState().init();
    return () => detenerEscuchaAuth();
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const suscripcion = AppState.addEventListener("change", (estado) => {
      if (estado === "active") {
        void NetInfo.refresh().catch(() => console.warn("No se pudo verificar la conexión."));
      }
      focusManager.setFocused(estado === "active");
    });
    return () => suscripcion.remove();
  }, []);

  // Al cerrar sesión o entrar con otra cuenta se borra la caché:
  // así nunca se ven datos de la cuenta anterior.
  useEffect(() => {
    return useAuthStore.subscribe((estado, anterior) => {
      if (anterior.userId && estado.userId !== anterior.userId) {
        queryClient.clear();
        useNotificacionesStore.getState().limpiarNotificaciones();
      }
    });
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={esOscuro ? DarkTheme : DefaultTheme}>
        <StatusBar 
           barStyle={esOscuro ? "light-content" : "dark-content"}
        />
        <AnimatedSplashOverlay />
        {/* Listener global de notificaciones del conductor y eventos de viaje */}
        <NotificacionesGlobales />
        <Slot />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
