import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { authService } from "@/features/autenticacion/services/authService";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { OpcionCuenta } from "@/features/conductores/components/OpcionCuenta";
import { useTemaConductor, type ColoresConductor } from "@/features/conductores/theme/temaConductor";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Linking, ScrollView, StyleSheet, View } from "react-native";

export default function ConfiguracionConductor() {
  const { estilos: styles } = useTemaConductor(crearEstilos);
  const { modoPreferido, setModoPreferido } = useAltokkeTheme();
  const { logout } = useAuth();

  const [eliminandoCuenta, setEliminandoCuenta] = useState(false);
  const cambiarApariencia = () => {
    Alert.alert(
      "Apariencia",
      `Modo actual: ${modoPreferido}. Elige una opción:`,
      [
        { text: "Claro", onPress: () => setModoPreferido("claro") },
        { text: "Oscuro", onPress: () => setModoPreferido("oscuro") },
        { text: "Automático (Sistema)", onPress: () => setModoPreferido("automatico") },
        { text: "Cancelar", style: "cancel" },
      ]
    );
  };

  const abrirSeguridad = () => {
    router.push("/conductor/cuenta/seguridad");
  };

  const confirmarEliminarCuenta = () => {
    if (eliminandoCuenta) return;

    Alert.alert(
      "Eliminar cuenta",
      "¿Deseas eliminar tu cuenta de Altokke? Perderás el acceso y no podrás seguir utilizando esta cuenta. Algunos registros históricos podrán conservarse por obligaciones legales y operativas.",
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Eliminar cuenta",
          style: "destructive",
          onPress: async () => {
            try {
              setEliminandoCuenta(true);

              await authService.eliminarMiCuenta();

              router.replace("/(auth)/bienvenida");
            } catch (error: unknown) {
              const mensaje = error instanceof Error ? error.message : "Inténtalo nuevamente.";
              Alert.alert(
                "No se pudo eliminar la cuenta",
                mensaje
              );
            } finally {
              setEliminandoCuenta(false);
            }
          },
        },
      ]
    );
  };

  const cerrarSesion = () => {
    Alert.alert("Cerrar sesión", "¿Seguro que quieres salir de tu cuenta?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Cerrar sesión",
        style: "destructive",
        onPress: async () => {
          try {
            await logout();
          } catch (error) {
            console.error("Error al cerrar sesión:", error);
          }
          router.replace("/(auth)/login");
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <CabeceraConductor
        titulo="Configuración"
        mostrarAtras
        compacta
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.opciones}>
          <OpcionCuenta
            icono="notifications-outline"
            titulo="Notificaciones y permisos"
            descripcion="Abrir ajustes del dispositivo"
            onPress={() => void Linking.openSettings().catch(() => {
              Alert.alert("Ajustes", "Abre los ajustes del dispositivo y selecciona Altokke.");
            })}
          />
          <OpcionCuenta
            icono="moon"
            titulo="Apariencia"
            descripcion={`Modo: ${modoPreferido}`}
            onPress={cambiarApariencia}
          />
          <OpcionCuenta
            icono="help-circle-outline"
            titulo="Centro de ayuda"
            onPress={() => router.push("/conductor/cuenta/centro-ayuda")}
          />
          <OpcionCuenta
            icono="lock-closed"
            titulo="Privacidad y Seguridad"
            descripcion="Contraseña y opciones de seguridad"
            onPress={abrirSeguridad}
            ultimo
          />
        </View>

        <View style={styles.opcionesPeligro}>
          <OpcionCuenta
            icono="log-out"
            titulo="Cerrar sesión"
            descripcion="Salir de tu cuenta en este dispositivo"
            onPress={cerrarSesion}
          />
          <OpcionCuenta
            icono="trash"
            titulo="Eliminar cuenta"
            descripcion="Borrar definitivamente tus datos"
            peligro
            ultimo
            onPress={confirmarEliminarCuenta}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const crearEstilos = (c: ColoresConductor) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.fondo,
  },
  scrollContent: {
    padding: 20,
    gap: 16,
  },
  opciones: {
    backgroundColor: c.superficie,
    borderRadius: 16,
    overflow: "hidden",
  },
  opcionesPeligro: {
    backgroundColor: c.superficie,
    borderRadius: 16,
    overflow: "hidden",
  },
});
