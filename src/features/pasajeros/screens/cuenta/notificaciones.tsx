import { Ionicons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, Switch, View } from "react-native";
import { EncabezadoPantalla } from "@/features/pasajeros/components/EncabezadoPantalla";
import { ItemMenu } from "@/features/pasajeros/components/ItemMenu";
import { useNotificaciones } from "@/features/notificaciones/hooks/useNotificaciones";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";

type Clave =
  | "promociones"
  | "viaje"
  | "recordatorios"
  | "correo"
  | "push"
  | "sms";

interface Opcion {
  clave: Clave;
  icono: keyof typeof Ionicons.glyphMap;
  titulo: string;
  subtitulo: string;
}

const TIPOS: Opcion[] = [{
  clave: "viaje", icono: "navigate-outline", titulo: "Actualizaciones de viaje",
  subtitulo: "Avisos de tu viaje dentro de la aplicación",
}];

export default function Notificaciones() {
  const { colores } = useAltokkeTheme();
  const { preferencias, actualizarPreferencia } = useNotificaciones();

  const bloqueo = useRef(false);
  const [guardando, setGuardando] = useState(false);
  const cambiar = async (clave: Clave, value: boolean) => {
    if (bloqueo.current) return;
    bloqueo.current = true;
    setGuardando(true);
    try {
      await actualizarPreferencia(clave, value);
    } catch {
      Alert.alert("No se pudo guardar", "Se conservó tu preferencia anterior.");
    } finally {
      bloqueo.current = false;
      setGuardando(false);
    }
  };

  const renderItem = (opcion: Opcion) => (
    <ItemMenu
      key={opcion.clave}
      icono={opcion.icono}
      titulo={opcion.titulo}
      subtitulo={opcion.subtitulo}
      sinFlecha
      derecha={
        <Switch
          value={Boolean(preferencias[opcion.clave])}
          disabled={guardando}
          onValueChange={(value) => cambiar(opcion.clave, value)}
          trackColor={{
            false: colores.progresoInactivo,
            true: colores.primario,
          }}
          thumbColor={colores.superficie}
        />
      }
    />
  );

  return (
    <View style={[styles.container, { backgroundColor: colores.fondo }]}>
      <EncabezadoPantalla titulo="Notificaciones" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.contenido}
      >
        {TIPOS.map(renderItem)}

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  contenido: {
    paddingHorizontal: 20,
    paddingBottom: 30,
  },

});
