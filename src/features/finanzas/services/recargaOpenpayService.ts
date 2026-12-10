
import * as Crypto from "expo-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { invocarEdgeFunction, supabase } from "@/shared/api/supabase";
import {
  tokenizarTarjetaOpenpay,
  type DatosTarjetaOpenpay,
} from "../../../../modules/openpay-native/src";
import { decidirOrden } from "../utils/estadoRecarga";

export interface RespuestaRecargaOpenpay {
  ok: boolean;
  estado: string;
  order_id?: string;
  charge_id?: string;
  mensaje?: string;
  duplicada?: boolean;
  /** Monto de la orden a la que corresponde este resultado */
  monto?: number;
  /** true si el resultado es de una orden previa y no del intento actual */
  anterior?: boolean;
}

/** La app solo recarga en modo de pruebas. */
export const recargasDisponibles = process.env.EXPO_PUBLIC_OPENPAY_SANDBOX === "true";

/** Orden guardada en el celular (solo id y monto, nunca datos de tarjeta) y cómo figura en la billetera. */
async function leerOrdenPendiente() {
  const { data: { session }, error: errorSesion } = await supabase.auth.getSession();
  if (errorSesion || !session) throw new Error("Inicia sesión para recargar tu billetera.");

  const clave = `altokke.openpay.orden.${session.user.id}`;
  const guardada = await AsyncStorage.getItem(clave);
  const pendiente = guardada ? JSON.parse(guardada) as { id: string; monto: number } : null;
  if (!pendiente) return { clave, pendiente, estadoRegistrado: null };

  const { data, error } = await supabase.from("billetera_movimientos")
    .select("estado")
    .eq("conductor_id", session.user.id)
    .eq("openpay_order_id", pendiente.id)
    .maybeSingle();
  if (error) throw new Error("No se pudo verificar la recarga anterior. Inténtalo de nuevo con conexión.");
  return { clave, pendiente, estadoRegistrado: data?.estado ?? null };
}

export const recargaOpenpayService = {
  /** Consulta la orden anterior sin cobrar nada. null = no hay ninguna. */
  async consultarPendiente(): Promise<RespuestaRecargaOpenpay | null> {
    const { clave, pendiente, estadoRegistrado } = await leerOrdenPendiente();
    if (!pendiente) return null;

    const resuelta = estadoRegistrado === "completado" || estadoRegistrado === "fallido";
    if (resuelta) await AsyncStorage.removeItem(clave);
    return {
      ok: estadoRegistrado === "completado",
      estado: resuelta ? estadoRegistrado : "pendiente",
      order_id: pendiente.id,
      monto: pendiente.monto,
      anterior: true,
    };
  },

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

    if (!recargasDisponibles) {
      throw new Error(
        "Las recargas están habilitadas únicamente en modo de pruebas."
      );
    }

    const orden = await leerOrdenPendiente();
    const { clave, estadoRegistrado } = orden;
    let { pendiente } = orden;
    const habiaOrden = Boolean(pendiente);
    const decision = decidirOrden(pendiente, estadoRegistrado, monto);

    if (decision === "informar_anterior" && pendiente) {
      // La orden anterior ya se resolvió: se informa y NO se cobra el monto nuevo
      await AsyncStorage.removeItem(clave);
      return {
        ok: estadoRegistrado === "completado",
        estado: estadoRegistrado!,
        order_id: pendiente.id,
        monto: pendiente.monto,
        anterior: true,
      };
    }
    if (decision === "bloquear" && pendiente) {
      throw new Error(`Hay una recarga pendiente de S/ ${pendiente.monto.toFixed(2)}. Revisa el historial o usa el mismo monto para comprobar su estado.`);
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
      if (estado === 402 || (!habiaOrden && (estado === 400 || estado === 401 || estado === 403))) {
        await AsyncStorage.removeItem(clave).catch(() => {});
        throw error;
      }
      throw new Error("El resultado de la recarga aún no se pudo verificar. Consulta el historial antes de volver a intentarlo.");
    }

    if (respuesta.estado === "completado" || respuesta.estado === "fallido") {
      await AsyncStorage.removeItem(clave).catch(() => {});
    }
    return { ...respuesta, monto, anterior: false };
  },
};
