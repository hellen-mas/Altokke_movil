import { supabase } from "@/shared/api/supabase";

// El estado vigente de revisión vive en conductores_perfil.estado.
export async function obtenerDestinoInicialConductor(
  usuarioId: string
): Promise<"/(auth)/estado-solicitud" | "/conductor/inicio"> {
  if (!usuarioId) {
    throw new Error("Se requiere el ID del conductor.");
  }

  const { data, error } = await supabase
    .from("conductores_perfil")
    .select("estado")
    .eq("usuario_id", usuarioId)
    .maybeSingle();

  // Un fallo de consulta se lanza: no significa que la solicitud siga en revisión
  if (error) {
    throw new Error(
      `No se pudo consultar el estado de solicitud: ${error.message}`
    );
  }

  return data?.estado === "aprobado"
    ? "/conductor/inicio"
    : "/(auth)/estado-solicitud";
}
