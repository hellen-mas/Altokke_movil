import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { BotonPrincipal } from "@/shared/components/ui/BotonPrincipal";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { useViajeStore } from "../store/viajeStore";

export function EstadoRecuperacionViaje({ enContenido = false }: { enContenido?: boolean }) {
  const { colores } = useAltokkeTheme();
  const recuperacion = useViajeStore((s) => s.recuperacion);
  const error = useViajeStore((s) => s.errorRecuperacion);
  const solicitud = useViajeStore((s) => s.solicitudPendiente);
  const reintentar = useViajeStore((s) => s.recuperarViajeActivo);

  if (enContenido) {
    if (recuperacion !== "error") return null;
    return (
      <Text accessibilityRole="button" onPress={() => void reintentar()} style={{ color: colores.error, paddingVertical: 8 }}>
        {error}
      </Text>
    );
  }

  return (
    <View style={[styles.contenedor, { backgroundColor: colores.fondo }]}>
      {recuperacion === "verificando" && <ActivityIndicator color={colores.primario} />}
      <Text style={[styles.mensaje, { color: colores.secundario }]}>
        {solicitud?.tipo === "registrada"
          ? error ? "Tu solicitud está registrada. Reintenta para abrir el viaje." : "Solicitud registrada. Consultando tu viaje…"
          : error ?? (recuperacion === "verificando" ? "Verificando tu viaje…" : "Abriendo la pantalla del viaje…")}
      </Text>
      {recuperacion === "error" && <BotonPrincipal titulo="Reintentar" onPress={() => void reintentar()} />}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  mensaje: { textAlign: "center" },
});
