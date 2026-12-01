import { Ionicons } from "@expo/vector-icons";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ReactNode } from "react";
import {
  useTemaConductor,
  type ColoresConductor,
} from "@/features/conductores/theme/temaConductor";

interface CabeceraConductorProps {
  titulo: string;
  subtitulo?: string;
  mostrarAtras?: boolean;
  mostrarMarca?: boolean;
  compacta?: boolean;
  children?: ReactNode;
  onAtras?: () => void;
}

export function CabeceraConductor({
  titulo,
  subtitulo,
  mostrarAtras = false,
  mostrarMarca = false,
  compacta = false,
  children,
  onAtras,
}: CabeceraConductorProps) {
  const { esOscuro } = useAltokkeTheme();
  const { c, estilos } = useTemaConductor(crearEstilos);

  return (
    <>
      <StatusBar style={esOscuro ? "light" : "dark"} />
      <View style={[estilos.header, compacta && estilos.headerCompacto]}>
        <SafeAreaView edges={["top"]} style={estilos.safeArea}>
          {mostrarMarca && (
            <View style={estilos.marcaFila}>
              <View style={estilos.marca}>
                <Image
                  source={require("@/assets/images/logo-altokke-v2.png")}
                  style={estilos.logo}
                  resizeMode="contain"
                />
                <Text style={estilos.logoTexto}>Altokke</Text>
              </View>
            </View>
          )}

          <View style={estilos.fila}>
            {mostrarAtras && (
              <Pressable
                style={estilos.botonAtras}
                onPress={() => {
                  if (onAtras) {
                    onAtras();
                  } else {
                    router.back();
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Volver"
              >
                <Ionicons name="arrow-back" size={20} color={c.texto} />
              </Pressable>
            )}

            <View style={estilos.textos}>
              <Text
                style={[estilos.titulo, compacta && estilos.tituloCompacto]}
                numberOfLines={1}
              >
                {titulo}
              </Text>
              {subtitulo ? (
                <Text style={estilos.subtitulo} numberOfLines={2}>
                  {subtitulo}
                </Text>
              ) : null}
            </View>
          </View>

          {children ? <View style={estilos.extra}>{children}</View> : null}
        </SafeAreaView>
      </View>
    </>
  );
}

const crearEstilos = (c: ColoresConductor) =>
  StyleSheet.create({
    header: {
      width: "100%",
      paddingHorizontal: 20,
      paddingVertical: 12,
      backgroundColor: c.superficie,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.borde,
    },
    headerCompacto: { paddingVertical: 8 },
    safeArea: { width: "100%" },

    marcaFila: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 4,
      marginBottom: 4,
    },
    marca: { flexDirection: "row", alignItems: "center", gap: 8 },
    logo: { width: 30, height: 30 },
    logoTexto: {
      color: c.texto,
      fontSize: 18,
      fontWeight: "800",
      letterSpacing: 0.3,
    },
    fila: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
    botonAtras: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.superficieSuave,
    },
    textos: { flex: 1 },
    titulo: {
      color: c.texto,
      fontSize: 24,
      fontWeight: "800",
      letterSpacing: -0.3,
      fontVariant: ["tabular-nums"],
    },
    tituloCompacto: { fontSize: 20 },
    subtitulo: {
      marginTop: 3,
      color: c.textoSec,
      fontSize: 14,
      lineHeight: 18,
    },
    extra: { marginTop: 16 },
  });
