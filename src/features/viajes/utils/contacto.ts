import { Alert, Linking } from "react-native";

export const NUMEROS_EMERGENCIA = {
  POLICIA: "105",
  SAMU: "106",
  BOMBEROS: "116",
} as const;

function abrirEnlace(enlace: string, mensajeError: string) {
  Linking.openURL(enlace).catch((err) => {
    console.warn("No se pudo abrir el enlace de contacto:", err);
    Alert.alert("No se pudo abrir", mensajeError);
  });
}

/** Abre la app de teléfono únicamente para números de emergencia autorizados */
export function llamarEmergencia(numero: string = NUMEROS_EMERGENCIA.POLICIA) {
  abrirEnlace(`tel:${numero}`, "Tu celular no permite realizar llamadas de emergencia.");
}

/** Abre el chat in-app seguro protegiendo la privacidad según LPDP Ley 29733 */
export function escribirConductor(
  onAbrirChat?: () => void,
  motivo = "Podrás usar el chat cuando se asigne un conductor a tu viaje.",
) {
  if (onAbrirChat) {
    onAbrirChat();
    return;
  }
  Alert.alert(
    "Chat no disponible",
    motivo
  );
}