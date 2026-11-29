import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
  },
  zonaMapa: {
    flex: 1,
    position: "relative",
  },
  mapaCompleto: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  pieFijo: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  contenido: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  buscando: {
    alignItems: "center",
    paddingTop: 8,
  },
  tarjetaEstado: {
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 22,
    gap: 6,
  },
  buscandoTitulo: {
    marginTop: 8,
    fontSize: 19,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: -0.3,
  },
  buscandoDetalle: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  avisoEncontrado: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
  },
  avisoTexto: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 21,
  },
  seccion: {
    marginTop: 22,
    marginBottom: 12,
    fontSize: 16,
    fontWeight: "800",
  },
  acciones: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  accion: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 48,
    borderRadius: 999,
  },
  accionTexto: {
    fontSize: 14,
    fontWeight: "700",
  },
  tarjetaResumen: {
    gap: 12,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
  },
  filaLugar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 28,
  },
  lugarTexto: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
  },
  separador: {
    height: 1,
    marginVertical: 4,
  },
  datos: {
    flexDirection: "row",
    gap: 8,
  },
  dato: {
    flex: 1,
    gap: 5,
  },
  datoEtiqueta: {
    fontSize: 11,
  },
  datoValor: {
    fontSize: 14,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  botonCancelar: {
    height: 50,
    marginTop: 22,
    marginBottom: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 1,
  },
  botonCancelarTexto: {
    fontSize: 15,
    fontWeight: "700",
  },
  botonSeguir: {
    alignSelf: "stretch",
    marginTop: 16,
  },
  seccionOfertas: {
    marginTop: 16,
    gap: 10,
  },
  tituloOfertas: {
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 4,
    fontVariant: ["tabular-nums"],
  },
  tarjetaOferta: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  ofertaInfo: {
    flex: 1,
  },
  ofertaMonto: {
    fontSize: 20,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  ofertaTiempo: {
    fontSize: 12,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  ofertaBotones: {
    flexDirection: "row",
    gap: 8,
  },
  botonRechazarOferta: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  botonRechazarOfertaTexto: {
    fontSize: 12,
    fontWeight: "600",
  },
  botonAceptarOferta: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  botonAceptarOfertaTexto: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
});
