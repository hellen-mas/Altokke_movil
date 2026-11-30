import * as DocumentPicker from "expo-document-picker";
import { MAX_DOCUMENTO_KYC_BYTES } from "@/shared/utils/storageService";
import type { ArchivoDocumento } from "@/features/conductores/types/conductor";

export async function seleccionarDocumentoKyc(soloImagen = false): Promise<ArchivoDocumento | null> {
  const resultado = await DocumentPicker.getDocumentAsync({
    type: soloImagen ? ["image/*"] : ["application/pdf", "image/*"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (resultado.canceled) return null;

  const archivo = resultado.assets[0];
  if (!archivo?.uri) throw new Error("No se pudo acceder al archivo seleccionado.");
  const esPdf = archivo.mimeType === "application/pdf" || /\.pdf$/i.test(archivo.name);
  if (soloImagen && esPdf) throw new Error("Selecciona una imagen para este documento.");
  if (esPdf && archivo.size !== undefined && archivo.size > MAX_DOCUMENTO_KYC_BYTES) {
    throw new Error("El PDF no puede pesar más de 5 MB.");
  }
  return { uri: archivo.uri, nombre: archivo.name, tipo: archivo.mimeType };
}
