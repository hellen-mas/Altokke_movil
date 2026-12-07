import { Text, View } from "react-native";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { formatearSoles } from "@/shared/utils/formato";
import type { ResumenPagoViaje } from "../utils/pagoViajePasajero";
import { NOMBRE_METODO_PAGO } from "../utils/viaje";

export function DetallePagoViaje({ pago }: { pago: ResumenPagoViaje }) {
  const { colores } = useAltokkeTheme();
  const estado = pago.estado === "recibido" ? "Pago recibido" : pago.estado === "pendiente"
    ? "Pago pendiente" : "Estado de pago sin información";

  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: pago.estado === "recibido" ? colores.exitoTexto : colores.texto }}>
        {estado}
      </Text>
      <Text style={{ color: colores.secundario }}>
        {pago.metodo ? NOMBRE_METODO_PAGO[pago.metodo] : "Método de pago sin información"}
      </Text>
      {pago.pagaCon !== null && (
        <Text style={{ color: colores.texto }}>Paga con {formatearSoles(pago.pagaCon)}</Text>
      )}
      {pago.vuelto !== null && (
        <Text style={{ color: colores.texto }}>Vuelto estimado {formatearSoles(pago.vuelto)}</Text>
      )}
    </View>
  );
}
