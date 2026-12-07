import { StyleSheet } from "react-native";
import type { ColoresConductor } from "@/features/conductores/theme/temaConductor";

export const crearEstilos = (c: ColoresConductor) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: c.fondo,
    },
    container: {
      flex: 1,
    },
    scrollContent: {
      padding: 16,
      paddingBottom: 32,
    },
    centroVacio: {
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 64,
      paddingHorizontal: 24,
    },
    textoCargando: {
      marginTop: 16,
      fontSize: 15,
      color: c.textoSec,
      fontWeight: "500",
    },
    vacioTitulo: {
      fontSize: 18,
      fontWeight: "700",
      color: c.texto,
      textAlign: "center",
      marginBottom: 8,
    },
    vacioDescripcion: {
      fontSize: 14,
      color: c.textoSec,
      textAlign: "center",
      lineHeight: 20,
      marginBottom: 24,
    },
    botonActualizar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.primario,
      backgroundColor: c.superficie,
    },
    botonActualizarTexto: {
      color: c.primario,
      fontWeight: "600",
      fontSize: 14,
    },
    errorTitulo: {
      fontSize: 17,
      fontWeight: "700",
      color: c.error,
      marginTop: 12,
      marginBottom: 6,
    },
    errorDescripcion: {
      fontSize: 14,
      color: c.textoSec,
      textAlign: "center",
      marginBottom: 16,
    },
    botonReintentar: {
      backgroundColor: c.primario,
      paddingHorizontal: 20,
      paddingVertical: 10,
      borderRadius: 8,
    },
    botonReintentarTexto: {
      color: "#FFFFFF",
      fontWeight: "600",
    },
  });
