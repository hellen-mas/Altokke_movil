import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { supabase } from "@/shared/api/supabase";

const callbacksProcesados = new Set<string>();

export default function GoogleAuthCallback() {
  const params = useLocalSearchParams<{ code?: string; access_token?: string; refresh_token?: string; error?: string; error_description?: string }>();
  const ejecutado = useRef(false);

  useEffect(() => {
    if (ejecutado.current) return;
    ejecutado.current = true;

    const completarInicio = async () => {
      const errorOAuth = params.error_description ?? params.error;
      if (errorOAuth) throw new Error(errorOAuth);

      if (params.code) {
        if (callbacksProcesados.has(params.code)) {
          await supabase.auth.getSession();
        } else {
          callbacksProcesados.add(params.code);
          const { error } = await supabase.auth.exchangeCodeForSession(params.code);
          if (error) throw error;
        }
      } else if (params.access_token && params.refresh_token) {
        const clave = `${params.access_token.slice(-12)}:${params.refresh_token.slice(-12)}`;
        if (!callbacksProcesados.has(clave)) {
          callbacksProcesados.add(clave);
          const { error } = await supabase.auth.setSession({
            access_token: params.access_token,
            refresh_token: params.refresh_token,
          });
          if (error) throw error;
        }
      } else {
        throw new Error("Google no devolvió los datos de autenticación.");
      }

      router.replace("/");
    };

    void completarInicio().catch((error: unknown) => {
      console.error("No se pudo completar el inicio con Google:", error);
      router.replace("/(auth)/login");
    });
  }, [params]);

  return <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}><ActivityIndicator size="large" /></View>;
}
