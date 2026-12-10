import { StyleSheet, Text, View } from "react-native";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";

export function AvisoMapaViaje({ aproximada, calculando, avisoUbicacion }: {
  aproximada: boolean;
  calculando: boolean;
  avisoUbicacion?: string;
}) {
  const { colores } = useAltokkeTheme();
  const avisoRuta = aproximada
    ? "Ruta aproximada en línea recta. No representa las calles."
    : calculando ? "Calculando ruta por calles…" : null;
  if (!avisoRuta && !avisoUbicacion) return null;
  return (
    <View pointerEvents="none" style={[estilos.aviso, { backgroundColor: colores.superficie }]}>
      {avisoRuta && <Text style={{ color: colores.texto }}>{avisoRuta}</Text>}
      {avisoUbicacion && <Text style={{ color: colores.texto }}>{avisoUbicacion}</Text>}
    </View>
  );
}

const estilos = StyleSheet.create({
  aviso: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 62,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
});
