import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 26,
    paddingTop: 22,
    paddingBottom: 30,
  },
  contenido: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 50,
  },
  centro: {
    alignItems: "center",
    gap: 18,
  },
  iconoContenedor: {
    width: 76,
    height: 76,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 28,
  },
  titulo: {
    fontSize: 27,
    lineHeight: 34,
    fontWeight: "800",
    letterSpacing: -0.7,
    textAlign: "center",
    marginBottom: 14,
  },
  descripcion: {
    fontSize: 15,
    lineHeight: 24,
    textAlign: "center",
    maxWidth: 330,
  },
  tarjeta: {
    width: "100%",
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 20,
    marginTop: 36,
  },
  etiqueta: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
  filaEstado: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
  },
  valorEstado: {
    fontSize: 16,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  acciones: {
    gap: 10,
  },
  botonPrincipal: {
    minHeight: 56,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 18,
  },
  textoPrincipal: {
    fontSize: 15,
    fontWeight: "700",
  },
  botonSecundario: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  textoSecundario: {
    fontSize: 14,
    fontWeight: "600",
  },
});
