import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ContenedorGrupoAjustes } from "@/shared/components/ui/ContenedorGrupoAjustes";
import { FilaOpcionMenu } from "@/shared/components/ui/FilaOpcionMenu";
import { TituloAltokke } from "@/shared/components/ui/TituloAltokke";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { BotonCerrarSesion } from "./BotonCerrarSesion";
import { TarjetaPerfilCuenta } from "./TarjetaPerfilCuenta";
import type { GrupoOpcionesCuenta, RolCuenta } from "./tipos";

interface Props {
  rol: RolCuenta;
  perfil: {
    nombre: string;
    foto?: string | null;
    calificacion: number;
    viajes: number;
    estado?: string;
    enLinea?: boolean;
  };
  rutaEditarPerfil: Href;
  rutaConfiguracion: Href;
  grupos: GrupoOpcionesCuenta[];
  // Contenido propio del rol entre el perfil y las opciones (ej. billetera del conductor).
  extra?: ReactNode;
}

/**
 * Pantalla «Mi cuenta» compartida por pasajero y conductor (C-01).
 * Cada rol solo le pasa sus datos de perfil, sus grupos de opciones y, si quiere, un extra.
 */
export function PantallaCuenta({
  rol,
  perfil,
  rutaEditarPerfil,
  rutaConfiguracion,
  grupos,
  extra,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colores, esOscuro } = useAltokkeTheme();

  return (
    <View style={[styles.pantalla, { backgroundColor: colores.fondo }]}>
      <StatusBar style={esOscuro ? "light" : "dark"} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.contenido, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 36 }]}
      >
        <View style={styles.encabezado}>
          <TituloAltokke texto="Mi cuenta" style={styles.titulo} />
          <Pressable
            onPress={() => router.push(rutaConfiguracion)}
            accessibilityRole="button"
            accessibilityLabel="Abrir configuración"
            style={[styles.botonConfig, { backgroundColor: colores.exitoFondo }]}
          >
            <Ionicons name="settings-outline" size={21} color={colores.exitoTexto} />
          </Pressable>
        </View>

        <TarjetaPerfilCuenta
          rol={rol}
          {...perfil}
          onEditarPerfil={() => router.push(rutaEditarPerfil)}
        />

        {extra}

        {grupos.map((grupo) => (
          <ContenedorGrupoAjustes
            key={grupo.titulo}
            titulo={grupo.titulo}
            estilo={styles.grupo}
          >
            {grupo.opciones.map((opcion, indice) => (
              <FilaOpcionMenu
                key={opcion.titulo}
                icono={opcion.icono}
                titulo={opcion.titulo}
                descripcion={opcion.descripcion}
                onPress={() => router.push(opcion.ruta)}
                ultimo={indice === grupo.opciones.length - 1}
              />
            ))}
          </ContenedorGrupoAjustes>
        ))}

        <BotonCerrarSesion />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1 },
  contenido: { paddingHorizontal: 20 },
  encabezado: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  titulo: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  botonConfig: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  grupo: { marginBottom: 24 },
});
