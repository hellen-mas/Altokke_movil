import { supabase } from "@/shared/api/supabase";
import type { EstadoConductor } from "./conductorService";

// El estado vigente de revisión vive en conductores_perfil.estado.
export async function obtenerEstadoSolicitudConductor(
  usuarioId: string
): Promise<EstadoConductor> {
  if (!usuarioId) {
    throw new Error("Se requiere el ID del conductor.");
  }

  const { data, error } = await supabase
    .from("conductores_perfil")
    .select("estado")
    .eq("usuario_id", usuarioId)
    .single();

  if (error) {
    throw new Error(
      `No se pudo consultar el estado de solicitud: ${error.message}`
    );
  }

  if (!data?.estado) {
    throw new Error("No se encontró la solicitud del conductor.");
  }

  return data.estado as EstadoConductor;
}

export async function obtenerDestinoInicialConductor(
  usuarioId: string
): Promise<"/(auth)/estado-solicitud" | "/conductor/inicio"> {
  const estado = await obtenerEstadoSolicitudConductor(usuarioId);
  return estado === "aprobado"
    ? "/conductor/inicio"
    : "/(auth)/estado-solicitud";
}
