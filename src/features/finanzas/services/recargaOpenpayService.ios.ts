// En iOS no hay recargas todavía: la app lo explica en vez de mostrar un botón que falla.
import type { RespuestaRecargaOpenpay } from "./recargaOpenpayService";

export const recargasDisponibles = false;

export const recargaOpenpayService = {
  async consultarPendiente(): Promise<RespuestaRecargaOpenpay | null> {
    return null;
  },

  async recargar(
    _monto: number,
    _tarjeta: unknown
  ): Promise<RespuestaRecargaOpenpay> {
    throw new Error(
      "Las recargas con tarjeta todavía no están disponibles en iOS. Por ahora puedes realizarlas desde un dispositivo Android."
    );
  },
};
