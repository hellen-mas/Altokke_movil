import { useUbicacionConductor } from "@/features/conductores/store/ubicacionConductorStore";
import { type ColoresConductor, useTemaConductor } from "@/features/conductores/theme/temaConductor";
import { MENSAJES_GPS } from "@/features/conductores/utils/modoGps";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

/** Explica por qué no se está compartiendo bien la ubicación y qué hacer. */
export function AvisoGps() {
  const { estilos } = useTemaConductor(crearEstilos);
  const problema = useUbicacionConductor((estado) => estado.problema);
  const reintentar = useUbicacionConductor((estado) => estado.reintentar);

  if (!problema) return null;

  return (
    <View style={estilos.aviso} accessibilityRole="alert">
      <Text style={estilos.texto}>{MENSAJES_GPS[problema]}</Text>
      <View style={estilos.acciones}>
        <Pressable onPress={reintentar} accessibilityRole="button" hitSlop={8}>
          <Text style={estilos.boton}>Reintentar</Text>
        </Pressable>
        {/* Solo cuando la solución está en los ajustes del teléfono */}
        {(problema === "gps_apagado" || problema === "sin_permiso" || problema === "sin_permiso_bg") && (
          <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button" hitSlop={8}>
            <Text style={estilos.boton}>Abrir ajustes</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const crearEstilos = (c: ColoresConductor) =>
  StyleSheet.create({
    aviso: { padding: 12, borderRadius: 12, backgroundColor: c.ambarSuave, marginBottom: 12, gap: 8 },
    texto: { fontSize: 12, fontWeight: "700", color: c.ambar },
    acciones: { flexDirection: "row", gap: 20 },
    boton: { fontSize: 13, fontWeight: "800", color: c.texto },
  });
