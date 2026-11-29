import { StyleSheet } from "react-native";
import type { ColoresConductor } from "@/features/conductores/theme/temaConductor";

export const crearEstilos = (c: ColoresConductor) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.fondo,
    },
    contenido: {
      padding: 18,
      paddingBottom: 35,
    },
    tarjetaSaldo: {
      backgroundColor: c.headerA,
      borderRadius: 22,
      padding: 22,
      marginBottom: 26,
    },
    filaSuperior: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    etiquetaSaldo: {
      color: "#FFFFFF",
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 1,
    },
    badgePruebas: {
      backgroundColor: "rgba(255,255,255,0.15)",
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 8,
    },
    textoBadge: {
      color: "#FFFFFF",
      fontSize: 9,
      fontWeight: "800",
    },
    montoSaldo: {
      color: "#FFFFFF",
      fontSize: 36,
      fontWeight: "800",
      marginTop: 20,
      fontVariant: ["tabular-nums"],
    },
    descripcionSaldo: {
      color: "#D5E9DC",
      fontSize: 13,
      marginTop: 5,
      marginBottom: 18,
    },
    botonRecarga: {
      backgroundColor: c.primario,
    },
    avisoRecarga: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: "rgba(255,255,255,0.15)",
      padding: 12,
      borderRadius: 12,
      marginTop: 5,
    },
    textoAvisoRecarga: {
      flex: 1,
      color: "#FFFFFF",
      fontSize: 12,
      lineHeight: 18,
      fontWeight: "600",
    },
    encabezadoHistorial: {
      marginBottom: 14,
    },
    tituloHistorial: {
      color: c.texto,
      fontSize: 18,
      fontWeight: "800",
    },
    subtituloHistorial: {
      color: c.textoSec,
      fontSize: 12,
      marginTop: 4,
    },
    tarjetaMovimiento: {
      backgroundColor: c.superficie,
      borderRadius: 15,
      padding: 14,
      marginBottom: 10,
      flexDirection: "row",
      alignItems: "center",
      borderWidth: 1,
      borderColor: c.borde,
      gap: 11,
    },
    iconoMovimiento: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: c.primarioSuave,
      alignItems: "center",
      justifyContent: "center",
    },
    detalleMovimiento: {
      flex: 1,
    },
    nombreMovimiento: {
      color: c.texto,
      fontSize: 13,
      fontWeight: "700",
    },
    descripcionMovimiento: {
      color: c.textoSec,
      fontSize: 11,
      marginTop: 3,
    },
    fechaMovimiento: {
      color: c.textoSec,
      fontSize: 10,
      marginTop: 4,
      fontVariant: ["tabular-nums"],
    },
    estadoMovimiento: {
      color: c.primario,
      fontSize: 10,
      fontWeight: "700",
      marginTop: 4,
    },
    montoMovimiento: {
      fontSize: 13,
      fontWeight: "800",
      fontVariant: ["tabular-nums"],
    },
    estado: {
      alignItems: "center",
      justifyContent: "center",
      padding: 30,
      gap: 12,
    },
    textoVacio: {
      color: c.texto,
      fontSize: 15,
      fontWeight: "700",
      textAlign: "center",
    },
    textoSecundario: {
      color: c.textoSec,
      fontSize: 12,
      textAlign: "center",
    },
    textoReintentar: {
      color: c.primario,
      fontSize: 14,
      fontWeight: "700",
    },
  });
