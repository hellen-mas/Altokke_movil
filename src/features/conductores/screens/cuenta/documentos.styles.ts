import { StyleSheet } from "react-native";
import type { ColoresConductor } from "@/features/conductores/theme/temaConductor";

export const crearEstilos = (c: ColoresConductor) => StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.fondo,
    },
    scroll: {
      padding: 18,
      paddingBottom: 40,
    },
    encabezadoLista: { gap: 18 },
    separadorItem: { height: 12 },
    pie: { marginTop: 18 },
    encabezadoCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
    },
    iconoPrincipal: {
      width: 52,
      height: 52,
      borderRadius: 16,
      backgroundColor: c.primarioSuave,
      alignItems: "center",
      justifyContent: "center",
    },
    tituloPrincipal: {
      fontSize: 17,
      fontWeight: "800",
      color: c.texto,
    },
    descripcionPrincipal: {
      fontSize: 13,
      lineHeight: 19,
      color: c.textoSec,
    },
    seccionTitulo: {
      fontSize: 16,
      fontWeight: "800",
      color: c.texto,
      marginTop: 18,
      marginBottom: 14,
    },
    item: {
      minHeight: 82,
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: c.superficie,
      borderRadius: 14,
      padding: 14,
      gap: 12,
      borderWidth: 1,
      borderColor: c.borde,
    },
    itemPresionado: {
      opacity: 0.75,
    },
    itemDeshabilitado: {
      opacity: 0.55,
    },
    iconoDocumento: {
      width: 46,
      height: 46,
      borderRadius: 13,
      backgroundColor: c.primarioSuave,
      alignItems: "center",
      justifyContent: "center",
    },
    informacion: {
      flex: 1,
      gap: 4,
    },
    itemTitulo: {
      fontSize: 14,
      fontWeight: "700",
      color: c.texto,
    },
    itemDescripcion: {
      fontSize: 12,
      color: c.textoSec,
    },
    estadoContainer: {
      backgroundColor: c.superficie,
      borderRadius: 16,
      padding: 24,
      alignItems: "center",
      gap: 12,
      borderWidth: 1,
      borderColor: c.borde,
    },
    estadoTitulo: {
      fontSize: 16,
      fontWeight: "800",
      color: c.texto,
      textAlign: "center",
    },
    estadoTexto: {
      fontSize: 13,
      lineHeight: 19,
      color: c.textoSec,
      textAlign: "center",
    },
    botonReintentar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.primario,
      paddingHorizontal: 18,
      paddingVertical: 11,
      borderRadius: 12,
      gap: 8,
      marginTop: 4,
    },
    botonReintentarTexto: {
      color: "#FFFFFF",
      fontSize: 13,
      fontWeight: "700",
    },
});
