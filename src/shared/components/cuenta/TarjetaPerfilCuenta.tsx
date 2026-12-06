import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AvatarPerfil } from "@/shared/components/ui/AvatarPerfil";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { ETIQUETA_ROL, type RolCuenta } from "./tipos";

interface Props {
  rol: RolCuenta;
  nombre: string;
  foto?: string | null;
  calificacion: number;
  viajes: number;
  // Solo conductor: "Conductor activo", "En verificación", etc.
  estado?: string;
  enLinea?: boolean;
  onEditarPerfil: () => void;
}

/** Tarjeta centrada con avatar, nombre, rol, calificación y botón «Editar perfil». */
export function TarjetaPerfilCuenta({
  rol,
  nombre,
  foto,
  calificacion,
  viajes,
  estado,
  enLinea = false,
  onEditarPerfil,
}: Props) {
  const { colores } = useAltokkeTheme();

  return (
    <View
      style={[
        styles.tarjeta,
        { backgroundColor: colores.superficie, borderColor: colores.linea },
      ]}
    >
      <AvatarPerfil nombre={nombre} tamano={84} uri={foto} enLinea={enLinea} />

      <Text style={[styles.nombre, { color: colores.texto }]} numberOfLines={2}>
        {nombre}
      </Text>
      <Text style={[styles.rol, { color: colores.secundario }]}>
        {ETIQUETA_ROL[rol]}
      </Text>

      <View style={styles.estadisticas}>
        <Ionicons name="star" size={15} color="#D3A33B" />
        <Text style={[styles.textoEstadisticas, { color: colores.secundario }]}>
          {calificacion.toFixed(1)} · {viajes} {viajes === 1 ? "viaje" : "viajes"}
        </Text>
      </View>

      {estado ? (
        <View style={[styles.estado, { backgroundColor: colores.exitoFondo }]}>
          <Text style={[styles.textoEstado, { color: colores.exitoTexto }]}>
            {estado}
          </Text>
        </View>
      ) : null}

      <Pressable
        onPress={onEditarPerfil}
        accessibilityRole="button"
        accessibilityLabel="Editar perfil"
        style={({ pressed }) => [
          styles.botonEditar,
          {
            backgroundColor: pressed
              ? colores.primarioPresionado
              : colores.primario,
          },
        ]}
      >
        <Ionicons name="create-outline" size={16} color={colores.textoBoton} />
        <Text style={[styles.textoEditar, { color: colores.textoBoton }]}>
          Editar perfil
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 24,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 26,
  },
  nombre: { fontSize: 21, fontWeight: "700", textAlign: "center", marginTop: 14 },
  rol: { fontSize: 13, marginTop: 4 },
  estadisticas: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 },
  textoEstadisticas: { fontSize: 13, fontVariant: ["tabular-nums"] },
  estado: { marginTop: 10, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  textoEstado: { fontSize: 12, fontWeight: "700" },
  botonEditar: {
    marginTop: 20,
    minHeight: 42,
    paddingHorizontal: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 999,
  },
  textoEditar: { fontSize: 13, fontWeight: "700" },
});
