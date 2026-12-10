import { usePerfilConductor } from "@/features/conductores/hooks/use-perfil-conductor";
import { AvisoInformativo } from "@/shared/components/ui";
import { Pressable } from "react-native";

/** Avisa si el perfil está cargando, falló o es el de una consulta anterior. */
export function AvisoPerfil() {
  const { disponible, error, desactualizado, recargar } = usePerfilConductor();
  if (disponible && !desactualizado) return null;

  const texto = error
    ? `${error} Toca para reintentar.`
    : desactualizado
      ? "No pudimos actualizar tu perfil: ves los últimos datos consultados. Toca para reintentar."
      : "Cargando tu perfil…";

  return (
    <Pressable accessibilityRole="button" onPress={() => void recargar()}>
      <AvisoInformativo
        icono={error || desactualizado ? "cloud-offline-outline" : "time-outline"}
        texto={texto}
        variante="claro"
      />
    </Pressable>
  );
}
