import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { router } from "expo-router";
import { Alert, Pressable, StyleSheet, Text } from "react-native";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";

/** Pide confirmación, cierra la sesión y vuelve al login. Igual para ambos roles. */
export function BotonCerrarSesion() {
  const { colores } = useAltokkeTheme();
  const { logout } = useAuth();

  const dialogo = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const liberar = () => {
    dialogo.current = false;
    setOcupado(false);
  };

  const cerrarSesion = () => {
    if (dialogo.current) return;
    dialogo.current = true;
    setOcupado(true);
    Alert.alert("Cerrar sesión", "¿Seguro que quieres salir de tu cuenta?", [
      { text: "Cancelar", style: "cancel", onPress: liberar },
      {
        text: "Cerrar sesión",
        style: "destructive",
        onPress: async () => {
          try {
            await logout();
            router.replace("/(auth)/login");
          } catch (error: unknown) {
            console.error("Error al cerrar sesión:", error);
            Alert.alert("Error", "No se pudo cerrar sesión. Inténtalo nuevamente.");
          } finally {
            liberar();
          }
        },
      },
    ], { cancelable: true, onDismiss: liberar });
  };

  return (
    <Pressable
      onPress={cerrarSesion}
      disabled={ocupado}
      accessibilityState={{ disabled: ocupado, busy: ocupado }}
      accessibilityRole="button"
      accessibilityLabel="Cerrar sesión"
      style={({ pressed }) => [styles.boton, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name="log-out-outline" size={19} color={colores.error} />
      <Text style={[styles.texto, { color: colores.error }]}>Cerrar sesión</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boton: {
    minHeight: 50,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  texto: { fontSize: 14, fontWeight: "600" },
});
