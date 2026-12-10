import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Alert, Linking, Pressable, Text, View } from "react-native";
import { BotonSosEmergencia } from "@/features/viajes/components/BotonSosEmergencia";
import { metaDeNavegacion, tiempoEsperando, urlNavegacion } from "@/features/viajes/utils/navegacionConductor";
import type { crearEstilos } from "./viaje-activo.styles";

type EstilosViaje = ReturnType<typeof crearEstilos>;

function TiempoEspera({ styles, desde }: { styles: EstilosViaje; desde: string | null }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const intervalo = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(intervalo);
  }, []);
  const tiempo = tiempoEsperando(desde, ahora);
  return <Text style={styles.textoEspera}>{tiempo ? `Esperando ${tiempo}` : "Tiempo de espera sin datos"}</Text>;
}

/** Va fuera del scroll: lo que se necesita en plena carrera no se pierde al desplazar. */
export function BarraCarreraConductor({
  styles,
  estadoViaje,
  viajeId,
  recogida,
  destino,
  esperandoDesde,
}: {
  styles: EstilosViaje;
  estadoViaje: string;
  viajeId: string;
  recogida: { latitude: number; longitude: number } | null;
  destino: { latitude: number; longitude: number } | null;
  esperandoDesde: string | null;
}) {
  const meta = metaDeNavegacion(estadoViaje);

  const navegar = () => {
    const punto = meta === "recogida" ? recogida : destino;
    if (!punto) {
      Alert.alert("Ubicación no disponible", "Este viaje no tiene coordenadas válidas. Usa la dirección escrita.");
      return;
    }
    Linking.openURL(urlNavegacion(punto)).catch(() => {
      Alert.alert("No se pudo abrir el mapa", "Usa la dirección escrita del viaje.");
    });
  };

  return (
    <View style={styles.barraCarrera}>
      <View style={styles.barraCarreraPrincipal}>
        {meta ? (
          <Pressable style={styles.botonNavegar} onPress={navegar} accessibilityRole="button">
            <Ionicons name="navigate" size={18} color="#FFFFFF" />
            <Text style={styles.botonEtapaTexto}>
              {meta === "recogida" ? "Navegar a la recogida" : "Navegar al destino"}
            </Text>
          </Pressable>
        ) : (
          <TiempoEspera styles={styles} desde={esperandoDesde} />
        )}
      </View>
      <BotonSosEmergencia viajeId={viajeId} />
    </View>
  );
}
