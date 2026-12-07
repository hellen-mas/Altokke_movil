import { useEffect } from "react";
import { Alert } from "react-native";
import { useNotificaciones } from "@/features/notificaciones/hooks/useNotificaciones";
import { useViajeStore } from "../store/viajeStore";

export function useCancelacionConductor(visible: boolean) {
  const aviso = useViajeStore((s) => s.avisoCancelacion);
  const operacion = useViajeStore((s) => s.operacion);
  const { procesarEstadoViaje } = useNotificaciones();

  useEffect(() => {
    if (!visible || !aviso || useViajeStore.getState().avisoCancelacion !== aviso) return;
    // Espera el resultado del envío local antes de atribuir la cancelación.
    if (aviso.estado === "cancelado_pasajero" && operacion?.tipo === "cancelacion" &&
        operacion.viajeId === aviso.viajeId) return;
    useViajeStore.getState().consumirAvisoCancelacion();

    if (aviso.tipo === "propia") {
      procesarEstadoViaje(aviso.viajeId, "cancelado_pasajero");
      Alert.alert("Viaje cancelado", "Cancelaste tu solicitud de viaje.");
    } else if (aviso.tipo === "verificada") {
      procesarEstadoViaje(aviso.viajeId, "cancelado_pasajero");
      Alert.alert("Cancelación confirmada", "El viaje figura cancelado.");
    } else if (aviso.tipo === "reasignacion") {
      Alert.alert("El conductor no pudo continuar", aviso.motivo
        ? `${aviso.motivo}. Seguimos buscando otro conductor.`
        : "Seguimos buscando otro conductor.");
    } else {
      Alert.alert("El viaje fue cancelado", aviso.motivo ?? "La solicitud ya no está activa.");
    }
  }, [aviso, operacion, visible, procesarEstadoViaje]);
}
