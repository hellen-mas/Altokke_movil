import { Text } from "react-native";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import type { ConsultaConductorViaje } from "../hooks/use-conductor-viaje";
import { TarjetaConductor } from "./TarjetaConductor";

export function DatosConductorPasajero({ consulta }: { consulta: ConsultaConductorViaje }) {
  const { colores } = useAltokkeTheme();
  if (consulta.estado === "error") {
    return (
      <Text accessibilityRole="button" onPress={consulta.reintentar} style={{ color: colores.error }}>
        No se pudieron consultar los datos del conductor. Reintentar
      </Text>
    );
  }
  if (consulta.estado === "ausente") {
    return <Text style={{ color: colores.secundario }}>Datos del conductor aún no disponibles.</Text>;
  }
  return <TarjetaConductor conductor={consulta.conductor} />;
}
