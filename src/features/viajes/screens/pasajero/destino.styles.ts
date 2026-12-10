import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
  },

  zonaMapa: {
    flex: 1,
    position: "relative",
  },

  contenidoPanel: {
    paddingHorizontal: 16,
    paddingBottom: 2,
  },

  listaDeslizable: {
    flex: 1,
  },

  filaOrigen: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    minHeight: 76,
    borderRadius: 18,
    borderWidth: 1,
  },

  iconoOrigen: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  textoOrigen: {
    flex: 1,
    gap: 3,
  },

  etiqueta: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
  },

  origenNombre: {
    fontSize: 15,
    fontWeight: "700",
  },

  botonIntercambio: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  campoDestino: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 68,
    borderRadius: 18,
    borderWidth: 1.5,
  },

  campoDestinoTexto: {
    flex: 1,
    gap: 3,
  },

  input: {
    paddingVertical: 3,
    fontSize: 16,
    fontWeight: "600",
  },

  pie: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    borderTopWidth: 1,
  },

  encabezadoSugerencias: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
    marginBottom: 4,
  },

  lista: {
    paddingTop: 6,
    paddingBottom: 10,
  },

  sinResultados: {
    paddingVertical: 24,
    textAlign: "center",
    fontSize: 14,
  },

  lugar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    minHeight: 64,
  },

  lugarTextos: {
    flex: 1,
    gap: 3,
  },

  lugarNombre: {
    fontSize: 15,
    fontWeight: "700",
  },

  lugarDetalle: {
    fontSize: 12,
    lineHeight: 17,
  },

  ayudaMapa: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
  },

  ayudaMapaTexto: {
    fontSize: 11,
    flexShrink: 1,
  },

});
