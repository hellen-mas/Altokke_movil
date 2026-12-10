import { StyleSheet } from "react-native";
import { paletaColores } from "@/shared/theme/paletaColores";

export const styles = StyleSheet.create({
  areaSegura: { flex: 1, backgroundColor: paletaColores.fondoClaro },
  container: { flex: 1, backgroundColor: paletaColores.fondoClaro },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 80,
    backgroundColor: paletaColores.fondoClaro,
  },
  encabezado: {
    marginTop: 6,
    marginBottom: 8,
  },
  formulario: {
    width: "100%",
    gap: 12,
    marginTop: 16,
  },
  filaDoble: {
    width: "100%",
    flexDirection: "row",
    gap: 10,
  },
  campoMitad: {
    flex: 1,
    minWidth: 0,
  },
  confirmacion: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 24,
    paddingVertical: 12,
    paddingHorizontal: 4,
    minHeight: 48,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: paletaColores.bordeClaro,
    backgroundColor: paletaColores.inputClaro,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxActivo: {
    backgroundColor: paletaColores.primary,
    borderColor: paletaColores.primary,
  },
  confirmacionTexto: {
    flex: 1,
    color: paletaColores.textoClaro,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
  },
  aviso: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginTop: 12,
    paddingHorizontal: 4,
  },
  avisoTexto: {
    flex: 1,
    color: paletaColores.textoSecundarioClaro,
    fontSize: 12,
    lineHeight: 18,
  },
  navegacion: {
    marginTop: "auto",
    paddingTop: 28,
    gap: 12,
  },
});
