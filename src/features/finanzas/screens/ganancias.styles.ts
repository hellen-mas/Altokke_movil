import { StyleSheet } from "react-native";
import type { ColoresConductor } from "@/features/conductores/theme/temaConductor";

export const ALTURA_MAXIMA_BARRA = 90;

export const crearEstilos = (c: ColoresConductor) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.fondo,
    },
    scrollContent: {
      paddingHorizontal: 18,
      paddingTop: 16,
      paddingBottom: 30,
    },
    cargandoContenedor: {
      paddingVertical: 60,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
    },
    cargandoTexto: {
      fontSize: 14,
      color: c.textoSec,
    },
    errorContenedor: {
      paddingVertical: 40,
      alignItems: "center",
      gap: 12,
    },
    errorTexto: {
      fontSize: 14,
      color: c.error,
      textAlign: "center",
    },
    botonReintentar: {
      backgroundColor: c.primario,
      paddingHorizontal: 20,
      paddingVertical: 10,
      borderRadius: 12,
      marginTop: 8,
    },
    botonReintentarTexto: {
      color: "#FFFFFF",
      fontWeight: "700",
      fontSize: 14,
    },
    portada: { padding: 16, gap: 5, backgroundColor: c.primarioSuave, borderRadius: 12 },
    tarjeta: { marginTop: 22, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.borde },
    filaResumen: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    montoGrande: {
      fontVariant: ["tabular-nums"],
      fontSize: 26,
      fontWeight: "800",
      color: c.texto,
    },
    variacionTexto: {
      fontSize: 12,
      fontWeight: "700",
      color: c.primario,
    },
    filaDatos: {
      flexDirection: "row",
      marginTop: 16,
      paddingTop: 14,

    },
    dato: {
      flex: 1,
    },
    datoEtiqueta: {
      fontSize: 11,
      color: c.textoSec,
    },
    datoValor: {
      fontVariant: ["tabular-nums"],
      marginTop: 4,
      fontSize: 15,
      fontWeight: "700",
      color: c.texto,
    },
    tituloSeccion: {
      fontSize: 15,
      fontWeight: "700",
      color: c.texto,
    },
    subtituloSeccion: {
      marginTop: 2,
      fontSize: 11,
      color: c.textoSec,
    },
    grafico: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: "space-between",
      marginTop: 18,
      height: ALTURA_MAXIMA_BARRA + 36,
    },
    columnaBarra: {
      flex: 1,
      alignItems: "center",
    },
    montoBarra: {
      fontVariant: ["tabular-nums"],
      fontSize: 10,
      color: c.textoSec,
      marginBottom: 4,
      height: 12,
    },
    barra: {
      width: 14,
      borderRadius: 7,
    },
    diaEtiqueta: {
      marginTop: 6,
      fontSize: 11,
      color: c.textoSec,
    },
    filaViaje: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.borde,
    },
    sinBorde: {
      borderBottomWidth: 0,
    },
    iconoViaje: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.primarioSuave,
    },
    textosViaje: {
      flex: 1,
    },
    rutaViaje: {
      fontSize: 13,
      fontWeight: "600",
      color: c.texto,
    },
    fechaViaje: {
      marginTop: 2,
      fontSize: 11,
      color: c.textoSec,
    },
    montoViaje: {
      fontVariant: ["tabular-nums"],
      fontSize: 14,
      fontWeight: "700",
      color: c.texto,
    },
    vacioContenedor: {
      paddingVertical: 24,
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    vacioTexto: {
      fontSize: 13,
      color: c.textoSec,
      textAlign: "center",
    },
    tarjetaBilletera: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.borde,
      marginBottom: 20,
    },
    saldoTitulo: {
      fontSize: 12,
      color: c.textoSec,
    },
    saldoTexto: {
      fontVariant: ["tabular-nums"],
      fontSize: 16,
      fontWeight: "800",
      color: c.texto,
      marginTop: 2,
    },
  });
