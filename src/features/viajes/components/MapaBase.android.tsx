import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import Constants, { ExecutionEnvironment } from "expo-constants";
import type { MapaBaseProps } from "@/features/viajes/types/tiposMapa";
import { MapaGoogle } from "./MapaGoogle";
import { MapaMapLibre } from "./MapaMapLibre";

// En Expo Go los mosaicos de Google Maps no cargan en Android sin clave de desarrollo.
// En producción se usa Google Maps con fallback automático a MapLibre ante micro-cortes.
const EN_EXPO_GO =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const MAPAS_GOOGLE_CONFIGURADO = Constants.expoConfig?.extra?.mapasGoogleAndroid === true;

export function MapaBase(props: MapaBaseProps) {
  const [falloGoogle, setFalloGoogle] = useState(false);

  const { colores } = useAltokkeTheme();
  const { onError } = props;
  const usarAlternativa = useCallback(() => {
    setFalloGoogle(true);
    onError?.();
  }, [onError]);

  if (EN_EXPO_GO || !MAPAS_GOOGLE_CONFIGURADO) return <MapaMapLibre {...props} />;
  if (falloGoogle) {
    return (
      <View style={[styles.mapa, props.style]}>
        <MapaMapLibre {...props} style={styles.mapa} />
        <Pressable accessibilityRole="button" onPress={() => setFalloGoogle(false)}
          style={[styles.reintentar, { backgroundColor: colores.superficie }]}>
          <Text style={{ color: colores.texto }}>Reintentar Google Maps</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <MapaGoogle
      {...props}
      onError={usarAlternativa}
    />
  );
}

const styles = StyleSheet.create({
  mapa: { flex: 1 },
  reintentar: { position: "absolute", top: 12, alignSelf: "center", padding: 12, minHeight: 44, borderRadius: 12, justifyContent: "center" },
});
