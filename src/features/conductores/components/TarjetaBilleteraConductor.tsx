import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useBilletera } from "@/features/finanzas/hooks/use-billetera";
import { useTemaConductor, type ColoresConductor } from "@/features/conductores/theme/temaConductor";

/** Acceso a «Mi billetera» con el saldo disponible (solo conductor). */
export function TarjetaBilleteraConductor() {
  const { estilos: styles } = useTemaConductor(crearEstilos);
  const { saldo, cargando, error } = useBilletera();

  const saldoTexto = error
    ? "Saldo no disponible"
    : cargando
      ? "Consultando..."
      : saldo === null
        ? "Saldo no disponible"
        : `S/ ${saldo.toFixed(2)}`;

  return (
    <Pressable
      style={styles.tarjeta}
      onPress={() =>
        router.push({
          pathname: "/conductor/billetera",
          params: { origen: "cuenta" },
        })
      }
      accessibilityRole="button"
      accessibilityLabel="Abrir mi billetera"
    >
      <View style={styles.fila}>
        <View style={styles.icono}>
          <Ionicons name="wallet-outline" size={23} color="#FFFFFF" />
        </View>

        <View style={styles.textos}>
          <Text style={styles.titulo}>Mi billetera</Text>
          <Text style={styles.descripcion}>Saldo disponible</Text>
        </View>

        <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
      </View>

      <Text style={styles.saldo}>{saldoTexto}</Text>
      <Text style={styles.pie}>Administra tu dinero y recarga tu saldo</Text>
    </Pressable>
  );
}

const crearEstilos = (c: ColoresConductor) =>
  StyleSheet.create({
    tarjeta: {
      marginBottom: 26,
      padding: 19,
      borderRadius: 20,
      backgroundColor: c.headerA,
      borderWidth: 1,
      borderColor: c.headerB,
    },
    fila: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    icono: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: "rgba(255,255,255,0.15)",
      alignItems: "center",
      justifyContent: "center",
    },
    textos: {
      flex: 1,
    },
    titulo: {
      color: "#FFFFFF",
      fontSize: 16,
      fontWeight: "800",
    },
    descripcion: {
      color: "rgba(255,255,255,0.75)",
      fontSize: 12,
      marginTop: 3,
    },
    saldo: {
      color: "#FFFFFF",
      fontSize: 30,
      fontWeight: "800",
      marginTop: 17,
      fontVariant: ["tabular-nums"],
    },
    pie: {
      color: "rgba(255,255,255,0.78)",
      fontSize: 12,
      marginTop: 4,
    },
  });
