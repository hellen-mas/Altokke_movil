import { supabase } from "@/shared/api/supabase";
import type { Database } from "@/shared/types/database.schema";
import { BUCKET_DOCUMENTOS_KYC, storageService, type ArchivoSubida, type TipoDocumento as TipoSubida } from "@/shared/utils/storageService";

type TipoDocumento =
  Database["public"]["Enums"]["tipo_documento"];

// La URL firmada tendrá una vigencia de 5 minutos
const DURACION_URL_SEGUNDOS = 300;

export const ETIQUETAS_DOCUMENTOS: Record<TipoDocumento, string> = {
    DNI: "Documento de identidad",
    DNI_FRONTAL: "DNI - Frontal",
    DNI_POSTERIOR: "DNI - Reverso",
    SELFIE: "Selfie con DNI",
    LICENCIA: "Licencia de conducir",
    SOAT: "SOAT",
    ANTECEDENTES: "Antecedentes penales",
    TARJETA_PROPIEDAD: "Tarjeta de propiedad",
    FOTO_VEHICULO: "Foto del vehículo",
    DOCUMENTO_ADICIONAL: "Documento adicional",
};

export interface DocumentoConductor {
    id: string;
    tipo: TipoDocumento;
    titulo: string;
    ruta: string;
    fechaSubida: string;
    formato: "pdf" | "imagen";
    estado: Database["public"]["Enums"]["estado_verificacion"];
    motivo: string | null;
    vencimiento: string | null;
}

export const documentosConductorService = {
    // Obtiene los docs registrados del conductor
    async obtenerDocumentos(
        usuarioId: string
    ): Promise<DocumentoConductor[]> {
        if (!usuarioId) {
            throw new Error("No se identificó al conductor.");
        }

        const { data, error } = await supabase
            .from("documentos")
            .select("id, tipo, url_archivo, fecha_subida, estado, motivo_rechazo, fecha_vencimiento")
            .eq("usuario_id", usuarioId)
            .order("fecha_subida", { ascending: false, nullsFirst: false })
            .order("id", { ascending: false });
        
        if (error) {
            throw new Error(
                `No se pudieron consultar los documentos: ${error.message}`
            );
        }

        const vistos = new Set<TipoDocumento>();
        return (data ?? []).flatMap((documento) => {
            if (vistos.has(documento.tipo)) return [];
            vistos.add(documento.tipo);
            const ruta = documento.url_archivo;
            const esPdf = ruta.toLowerCase().endsWith(".pdf");

            return [{
                id: documento.id,
                tipo: documento.tipo,
                titulo: ETIQUETAS_DOCUMENTOS[documento.tipo],
                ruta,
                fechaSubida: documento.fecha_subida,
                formato: esPdf ? "pdf" : "imagen",
                estado: documento.estado ?? "pendiente",
                motivo: documento.motivo_rechazo,
                vencimiento: documento.fecha_vencimiento ?? null,
            }];
        });
    },

    async subirDocumento(usuarioId: string, tipo: TipoSubida, adjunto: ArchivoSubida) {
        await storageService.subirLoteDocumentos(usuarioId, [{ tipo, adjunto }]);
    },

    // Genera una URL firmada para consultar un documento privado
    async obtenerUrlFirmada(
        usuarioId: string,
        ruta: string
    ): Promise<string> {
        if (!usuarioId || !ruta) {
            throw new Error("Faltan datos para abrir el documento.");
        }

        // Impide solicitar archivos de otras carpetas.
        if (
            !ruta.startsWith(`${usuarioId}/`) ||
            ruta.includes("..")
        ) {
            throw new Error(
                "No tienes autorización para consultar este documento."
            );
        }

        const { data, error } = await supabase.storage
            .from(BUCKET_DOCUMENTOS_KYC)
            .createSignedUrl(ruta, DURACION_URL_SEGUNDOS);

        if (error || !data?.signedUrl) {
            throw new Error(
                error?.message || "No se pudo generar el enlace del documento."
            );
        }

        return data.signedUrl;
    },
};
