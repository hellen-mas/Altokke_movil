import { useState } from "react";
import { Alert } from "react-native";
import { useViajeStore } from "../store/viajeStore";
import { viajeService } from "../services/viajeService";
import { puedeCancelarViaje } from "../utils/operacionesViajePasajero";

export function useCancelarViaje() {
  const viaje = useViajeStore((s) => s.viajeActivo);
  const versionCuenta = useViajeStore((s) => s.versionCuenta);
  const recuperacion = useViajeStore((s) => s.recuperacion);
  const operacion = useViajeStore((s) => s.operacion);
  const pendiente = useViajeStore((s) => s.cancelacionPorVerificar);
  const [modalVisible, setModalVisible] = useState(false);

  const cancelando = operacion?.tipo === "cancelacion";
  const esCancelable = recuperacion === "existente" && !pendiente && puedeCancelarViaje(viaje?.estado);

  const solicitarCancelacion = () => {
    if (esCancelable && !operacion) setModalVisible(true);
  };

  const cerrarModal = () => {
    if (!cancelando) setModalVisible(false);
  };

  const confirmarCancelacion = async (motivo: string) => {
    if (!viaje || !motivo.trim()) return;
    const liberar = useViajeStore.getState().bloquearOperacion({ tipo: "cancelacion", viajeId: viaje.id }, versionCuenta);
    if (!liberar) return;
    try {
      const resultado = await viajeService.cancelarViaje(viaje.id, motivo);
      const actual = useViajeStore.getState();
      if (actual.versionCuenta !== versionCuenta) return;

      if (resultado.tipo === "confirmada") {
        setModalVisible(false);
        actual.confirmarCancelacion(viaje.id, versionCuenta);
        return;
      }

      if (resultado.tipo === "rechazada") liberar();
      else {
        actual.verificarCancelacion(viaje.id, versionCuenta);
        setModalVisible(false);
      }

      if (actual.viajeActivo?.id !== viaje.id) return;
      const leido = await actual.recuperarViajeActivo({ silenciosa: true });
      const verificado = useViajeStore.getState();
      if (verificado.versionCuenta !== versionCuenta || verificado.viajeActivo?.id !== viaje.id) return;
      if (resultado.tipo === "rechazada") {
        Alert.alert("No se pudo cancelar", resultado.mensaje);
      } else if (leido && verificado.recuperacion === "existente") {
        Alert.alert("El viaje sigue activo", "Si aún quieres cancelarlo, vuelve a intentarlo.");
      } else if (verificado.recuperacion === "error") {
        Alert.alert("Cancelación sin confirmar", "Verifica el viaje antes de volver a cancelar.");
      }
    } finally {
      liberar();
    }
  };

  return { cancelando, esCancelable, modalVisible, solicitarCancelacion, cerrarModal, confirmarCancelacion };
}
