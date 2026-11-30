
import * as Crypto from "expo-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { invocarEdgeFunction, supabase } from "@/shared/api/supabase";
import {
  tokenizarTarjetaOpenpay,
  type DatosTarjetaOpenpay,
} from "../../../../modules/openpay-native/src";

export interface RespuestaRecargaOpenpay {
  ok: boolean;
  estado: string;
  order_id?: string;
  charge_id?: string;
  mensaje?: string;
  duplicada?: boolean;
}

export const recargaOpenpayService = {
  async recargar(
    monto: number,
    tarjeta: DatosTarjetaOpenpay
  ): Promise<RespuestaRecargaOpenpay> {
    if (
      !Number.isFinite(monto) ||
      monto < 1 ||
      monto > 99999 ||
      Math.round(monto * 100) / 100 !== monto
    ) {
      throw new Error("Ingresa un monto válido desde S/ 1.00.");
    }

    if (process.env.EXPO_PUBLIC_OPENPAY_SANDBOX !== "true") {
      throw new Error(
        "Las recargas están habilitadas únicamente en modo de pruebas."
      );
    }

    const { data: { session }, error: errorSesion } = await supabase.auth.getSession();
    if (errorSesion || !session) throw new Error("Inicia sesión para recargar tu billetera.");

    const clave = `altokke.openpay.orden.${session.user.id}`;
    const guardada = await AsyncStorage.getItem(clave);
    let pendiente = guardada ? JSON.parse(guardada) as { id: string; monto: number } : null;

    if (pendiente) {
      const { data, error } = await supabase.from("billetera_movimientos")
        .select("estado")
        .eq("conductor_id", session.user.id)
        .eq("openpay_order_id", pendiente.id)
        .maybeSingle();
      if (error) throw new Error("No se pudo verificar la recarga anterior. Inténtalo de nuevo con conexión.");
      if (data?.estado === "completado" || data?.estado === "fallido") {
        await AsyncStorage.removeItem(clave);
        return { ok: data.estado === "completado", estado: data.estado, order_id: pendiente.id };
      }
      if (pendiente.monto !== monto) {
        throw new Error(`Hay una recarga pendiente de S/ ${pendiente.monto.toFixed(2)}. Revisa el historial o usa el mismo monto para comprobar su estado.`);
      }
    }

    const { tokenId, deviceSessionId } =
      await tokenizarTarjetaOpenpay(tarjeta);

    if (!tokenId || !deviceSessionId) {
      throw new Error("Openpay no pudo tokenizar la tarjeta.");
    }

    pendiente ??= { id: `altokke_${Crypto.randomUUID().replace(/-/g, "")}`, monto };
    await AsyncStorage.setItem(clave, JSON.stringify(pendiente));

    let respuesta: RespuestaRecargaOpenpay;
    try {
      respuesta = await invocarEdgeFunction<RespuestaRecargaOpenpay>(
        "openpay-charge",
        { token_id: tokenId, device_session_id: deviceSessionId, amount: monto, order_id: pendiente.id },
        60000
      );
    } catch (error) {
      const estado = (error as { status?: number } | null)?.status;
      if (estado === 402 || (!guardada && (estado === 400 || estado === 401 || estado === 403))) {
        await AsyncStorage.removeItem(clave).catch(() => {});
        throw error;
      }
      throw new Error("El resultado de la recarga aún no se pudo verificar. Consulta el historial antes de volver a intentarlo.");
    }

    if (respuesta.estado === "completado" || respuesta.estado === "fallido") {
      await AsyncStorage.removeItem(clave).catch(() => {});
    }
    return respuesta;
  },
};
