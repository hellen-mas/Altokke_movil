import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
  },

  contenido: {
    paddingBottom: 28,
  },

  // ORIGEN Y DESTINO

  tarjetaRuta: {
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 22,
  },

  filaOrigen: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    gap: 10,
  },

  indicadorOrigen: {
    width: 24,
    alignItems: "center",
    justifyContent: "center",
  },

  puntoOrigen: {
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },

  textoOrigen: {
    flex: 1,
    gap: 4,
  },

  etiquetaUbicacion: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.8,
  },

  origenDetalle: {
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 19,
  },

  botonEditar: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },

  divisorRuta: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 34,
  },

  filaDestino: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  indicadorDestino: {
    width: 24,
    alignItems: "center",
    justifyContent: "center",
  },

  destinoTexto: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
  },

  avisoUbicacion: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
    marginHorizontal: 20,
  },

  avisoTexto: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },

  // VIAJE ACTIVO

  viajeActivo: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 14,
    marginHorizontal: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
  },

  viajeActivoTextos: {
    flex: 1,
    gap: 4,
  },

  viajeActivoTitulo: {
    fontSize: 15,
    fontWeight: "700",
  },

  textoPequeno: {
    fontSize: 12,
  },

  // MAPA

  seccionMapa: {
    marginTop: 16,
    marginHorizontal: 16,
  },

  mapa: {
    height: 225,
    borderRadius: 20,
  },

  seccionTitulo: {
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.35,
  },

  seccionDescripcion: {
    fontSize: 12,
    lineHeight: 18,
  },

  // LUGARES

  encabezadoFrecuentes: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 16,
    marginHorizontal: 18,
  },

  tituloFrecuentes: {
    flex: 1,
    gap: 4,
  },

  verTodos: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingVertical: 10,
    paddingLeft: 8,
  },

  verTodosTexto: {
    fontSize: 13,
    fontWeight: "600",
  },

  frecuentes: {
    flexGrow: 1,
    justifyContent: "center",
    gap: 8,
    marginTop: 20,
    marginHorizontal: 16,
  },

  frecuente: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },

  frecuenteIcono: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },

  frecuenteNombre: {
    fontSize: 14,
    fontWeight: "600",
  },

  frecuenteDetalle: {
    fontSize: 10,
    textAlign: "center",
  },

  // SEGURIDAD

  seguridad: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 16,
    marginHorizontal: 18,
    paddingVertical: 12,
  },

  seguridadIcono: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
  },

  seguridadTextos: {
    flex: 1,
    gap: 3,
  },

  seguridadTitulo: {
    fontSize: 14,
    fontWeight: "700",
  },

  seguridadDetalle: {
    fontSize: 12,
    lineHeight: 17,
  },

  // BOTÓN PRINCIPAL

  botonSolicitar: {
    marginTop: 16,
    marginHorizontal: 16,
    width: "auto",
    minHeight: 54,
  },
});
