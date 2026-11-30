import { supabase } from "@/shared/api/supabase";
import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";

const GOOGLE_CALLBACK_NATIVO = "altokkemovil:///google-auth";

/** Abre Google OAuth y procesa el callback de vuelta al esquema nativo de Altokke. */
export async function loginConGoogleOAuth() {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    throw new Error(
      "El inicio de sesión con Google necesita la aplicación Altokke instalada. Expo Go no puede abrir el enlace de regreso."
    );
  }

  const redirectUrl = Platform.OS === "web"
    ? AuthSession.makeRedirectUri({ scheme: "altokkemovil" })
    : GOOGLE_CALLBACK_NATIVO;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: redirectUrl, skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data?.url) {
    throw new Error("No se pudo generar la URL de autenticación con Google.");
  }

  const resultado = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);
  if (resultado.type !== "success" || !resultado.url) return null;

  const callbackUrl = new URL(resultado.url);
  const parametros = new URLSearchParams(callbackUrl.search);
  const parametrosHash = new URLSearchParams(callbackUrl.hash.replace(/^#/, ""));
  parametrosHash.forEach((valor, clave) => parametros.set(clave, valor));

  const errorOAuth = parametros.get("error_description") || parametros.get("error");
  if (errorOAuth) throw new Error(errorOAuth);

  const codigo = parametros.get("code");
  if (codigo) {
    const { data: sesion, error: errorSesion } =
      await supabase.auth.exchangeCodeForSession(codigo);
    if (errorSesion) throw errorSesion;
    return sesion.session?.user ?? null;
  }

  const accessToken = parametros.get("access_token");
  const refreshToken = parametros.get("refresh_token");
  if (!accessToken || !refreshToken) {
    throw new Error("Google regresó a la app sin una sesión válida. Inténtalo nuevamente.");
  }

  const { data: sesion, error: errorSesion } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (errorSesion) throw errorSesion;
  return sesion.session?.user ?? null;
}
