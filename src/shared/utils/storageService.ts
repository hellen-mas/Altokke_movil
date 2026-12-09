import { supabase, invocarEdgeFunction } from "@/shared/api/supabase";
import { decode } from "base64-arraybuffer";
import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { mapearErrorDatabase } from "./erroresDatabase";

export type TipoDocumento =
  | "DNI_FRONTAL"
  | "DNI_POSTERIOR"
  | "SELFIE"
  | "LICENCIA"
  | "SOAT"
  | "ANTECEDENTES"
  | "FOTO_VEHICULO"
  | "DOCUMENTO_ADICIONAL";

export const BUCKET_DOCUMENTOS_KYC = "documentos-conductores";
export const MAX_DOCUMENTO_KYC_BYTES = 5 * 1024 * 1024;

export function fechaActualKyc() {
  const desfaseLimaMs = 5 * 60 * 60 * 1000;
  return new Date(Date.now() - desfaseLimaMs).toISOString().slice(0, 10);
}

export interface ArchivoSubida {
  uri: string;
  nombre?: string;
  tipo?: string;
}

export interface OpcionesSubida {
  anchoMaximo?: number;
  calidad?: number;
  esPdf?: boolean;
}

export interface DocumentoParaSubir {
  tipo: TipoDocumento;
  adjunto: ArchivoSubida | string;
}

export interface RegistroDocumentoSubido {
  usuario_id: string;
  tipo: TipoDocumento;
  url_archivo: string;
}

export const storageService = {
  /**
   * Procesa y sube un archivo (imagen optimizada o PDF) a Supabase Storage
   */
  async subirArchivo(
    bucket: string,
    ruta: string,
    uri: string,
    opciones: OpcionesSubida = {}
  ): Promise<string> {
    const { anchoMaximo = 1200, calidad = 0.8, esPdf = false } = opciones;
    const esKyc = bucket === BUCKET_DOCUMENTOS_KYC;

    let uriFinal = uri;
    const contentType = esPdf ? "application/pdf" : "image/jpeg";

    // 1. storage_comprimir - bajamos la foto a 1200px
    if (!esPdf) {
      const imagen = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: anchoMaximo } }],
        { compress: calidad, format: ImageManipulator.SaveFormat.JPEG }
      );
      uriFinal = imagen.uri;
    }

    const info = await FileSystem.getInfoAsync(uriFinal);
    if (!info.exists) {
      throw new Error("El archivo no existe en el dispositivo.");
    }
    if (esKyc && (info.size === 0 || info.size > MAX_DOCUMENTO_KYC_BYTES)) {
      throw new Error("El documento debe contener datos y pesar como máximo 5 MB.");
    }

    // 2. storage_base64 - convertimos a base64 para subir
    const base64 = await FileSystem.readAsStringAsync(uriFinal, {
      encoding: FileSystem.EncodingType.Base64,
    });

    // 1. sightengine - valida la foto con ia
    // 1. bucket_publico - fotos de perfil (avatars)
    if (bucket === "avatars" && !esPdf) {
      const resultado = await invocarEdgeFunction<{
        ok: boolean;
        valid: boolean;
      }>("upload-avatar", {
        validateOnly: true,
        base64,
        mimeType: "image/jpeg",
      });

      if (!resultado.ok || !resultado.valid) {
        throw new Error (
          "La fotografía no superó la validación de seguridad"
        );
      }
    }

    // 3. storage_privado - guarda en la carpeta del usuario
    const rutaFinal = esKyc
      ? `${ruta}-${await digestStringAsync(CryptoDigestAlgorithm.SHA256, base64)}.${esPdf ? "pdf" : "jpg"}`
      : ruta;
    const almacenamiento = supabase.storage.from(bucket);
    const { error } = await almacenamiento.upload(rutaFinal, decode(base64), {
      contentType,
      upsert: !esKyc,
    });

    if (error) {
      if (esKyc) {
        const existente = await almacenamiento.exists(rutaFinal);
        if (existente.data === true) return rutaFinal;
      }
      throw new Error(mapearErrorDatabase(error, "No se pudo subir el archivo. Vuelve a intentarlo."), { cause: error });
    }

    return rutaFinal;
  },

  /**
   * Registra cada archivo antes de enviar el siguiente para conservar el progreso al reintentar.
   */
  // 2. bucket_privado - documentos protegidos con rls
  async subirLoteDocumentos(
    usuarioId: string,
    documentos: DocumentoParaSubir[],
  ): Promise<RegistroDocumentoSubido[]> {
    const documentosValidos = documentos.filter((d) => Boolean(d.adjunto));
    if (documentosValidos.length === 0) {
      return [];
    }

    // Consultar los documentos ya registrados
    const { data: existentes, error: errorConsulta } = await supabase
      .from("documentos")
      .select("tipo, url_archivo, estado, fecha_vencimiento")
      .eq("usuario_id", usuarioId)
      .order("fecha_subida", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false });

    if (errorConsulta) {
      throw new Error(
        mapearErrorDatabase(errorConsulta, "No se pudieron consultar los documentos."),
        { cause: errorConsulta }
      );
    }

    const hoy = fechaActualKyc();
    const registros: RegistroDocumentoSubido[] = [];

    for (const { tipo, adjunto } of documentosValidos) {
      const nombreDocumento = tipo.replaceAll("_", " ");
      // Evitar volver a registrar documentos existentes.
      const documentoExistente = existentes?.find((documento) => documento.tipo === tipo);

      if (documentoExistente && documentoExistente.estado !== "rechazado" &&
          (!documentoExistente.fecha_vencimiento || documentoExistente.fecha_vencimiento >= hoy)) {
        registros.push({
          usuario_id: usuarioId,
          tipo,
          url_archivo: documentoExistente.url_archivo,
        });
        continue;
      }

      const info: ArchivoSubida =
        typeof adjunto === "string"
          ? { uri: adjunto }
          : adjunto;

      const nombreNorm = (info.nombre || "").toLowerCase();
      const uriNorm = (info.uri || "")
        .toLowerCase()
        .split("?")[0];

      const esPdf =
        info.tipo === "application/pdf" ||
        nombreNorm.endsWith(".pdf") ||
        uriNorm.endsWith(".pdf");

      const prefijo = `${usuarioId}/${tipo.toLowerCase()}`;
      const ruta = await this.subirArchivo(BUCKET_DOCUMENTOS_KYC, prefijo, info.uri, {
        esPdf,
        anchoMaximo: 1200,
        calidad: 0.75,
      }).catch((error: unknown) => {
        throw new Error(`No se pudo subir el documento ${nombreDocumento}. ${mapearErrorDatabase(error, "Revisa el archivo o la conexión y vuelve a intentarlo.")}`, { cause: error });
      });

      const registro: RegistroDocumentoSubido = {
        usuario_id: usuarioId,
        tipo,
        url_archivo: ruta,
      };

      // 4. storage_bd - guarda la ruta en postgresql
      const { error: errorRegistro } = await supabase.rpc(
        "registrar_documento_conductor",
        {
          p_tipo: tipo,
          p_ruta: ruta,
        }
      );

      if (errorRegistro) {
        throw new Error(
          `No se pudo registrar el documento ${nombreDocumento}. ${mapearErrorDatabase(errorRegistro, "Vuelve a intentarlo.")}`,
          { cause: errorRegistro }
        );
      }

      registros.push(registro);
    }

    return registros;

  },

  // Obtiene la URL pública de un archivo almacenado
  obtenerUrlPublica(bucket: string, ruta: string) : string {
    const { data } = supabase.storage
      .from(bucket)
      .getPublicUrl(ruta);

    return data.publicUrl;
  },
};
