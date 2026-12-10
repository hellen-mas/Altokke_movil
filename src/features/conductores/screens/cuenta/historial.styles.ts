import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  resumen: {
    flexDirection: "row",
    marginHorizontal: 18,
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  resumenDato: {
    flex: 1,
    alignItems: "center",
  },
  resumenValor: {
    fontSize: 20,
    fontWeight: "800",
  },
  resumenEtiqueta: {
    fontSize: 13,
    marginTop: 2,
  },
  separador: {
    width: 1,
  },
  avisoError: {
    fontSize: 13,
    paddingHorizontal: 18,
    marginTop: 8,
  },
  filtros: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 18,
    marginTop: 12,
    marginBottom: 8,
  },
  filtro: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  filtroTexto: {
    fontSize: 13,
    fontWeight: "600",
  },
  listaContenedor: {
    flex: 1,
  },
  scroll: {
    padding: 18,
    paddingBottom: 40,
  },
  separadorItem: {
    height: 12,
  },
  vacio: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    gap: 12,
  },
  vacioTexto: {
    fontSize: 15,
  },
  tarjeta: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  filaHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  fecha: {
    fontSize: 13,
    fontWeight: "500",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  rutaBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  puntoOrigen: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  puntoDestino: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rutaLinea: {
    width: 2,
    height: 12,
    marginLeft: 3,
  },
  rutaTexto: {
    fontSize: 14,
    flex: 1,
  },
  monto: {
    fontSize: 18,
    fontWeight: "800",
  },
});
