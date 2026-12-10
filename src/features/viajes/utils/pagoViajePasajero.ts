import type { MetodoPago } from "../store/estadoViajePasajero";
import type { ViajePasajero } from "./viajePasajero";
import { validarYCalcularVuelto } from "./viaje";

export const MAXIMO_PAGA_CON = 100;

export function prepararPagoEfectivo(metodo: string, entrada: string, tarifa: number | undefined) {
  const texto = entrada.trim();
  if (metodo !== "efectivo" || !texto) return { tipo: "sinMonto" } as const;

  const pagaCon = /^\d+(?:[.,]\d{1,2})?$/.test(texto) ? Number(texto.replace(",", ".")) : NaN;
  if (!Number.isFinite(pagaCon) || pagaCon <= 0) {
    return { tipo: "invalido", mensaje: "Ingresa un monto positivo con hasta dos decimales." } as const;
  }
  if (pagaCon > MAXIMO_PAGA_CON) {
    return { tipo: "invalido", mensaje: `El monto máximo es S/ ${MAXIMO_PAGA_CON}.` } as const;
  }
  if (tarifa === undefined || !Number.isFinite(tarifa) || tarifa <= 0) return { tipo: "sinTarifa" } as const;
  if (pagaCon < tarifa) {
    return { tipo: "invalido", mensaje: "El monto debe cubrir la tarifa estimada." } as const;
  }
  return { tipo: "valido", pagaCon, vuelto: validarYCalcularVuelto(pagaCon, tarifa).vuelto } as const;
}

type CamposPago = Pick<ViajePasajero,
  "tarifa_final" | "tarifa_estimada" | "metodo_pago" | "paga_con" | "vuelto_estimado" | "pago_estado"
>;

function importeValido(valor: number | null, minimo: number) {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= minimo ? valor : null;
}

export type ResumenPagoViaje = {
  tarifa: number | null;
  tarifaAcordada: boolean;
  metodo: MetodoPago | null;
  pagaCon: number | null;
  vuelto: number | null;
  estado: "pendiente" | "recibido" | null;
};

export function obtenerResumenPago(viaje: CamposPago): ResumenPagoViaje {
  const tarifaFinal = importeValido(viaje.tarifa_final, 0.01);
  const { metodo_pago: metodo } = viaje;
  const efectivo = metodo === "efectivo";
  return {
    tarifa: tarifaFinal ?? importeValido(viaje.tarifa_estimada, 0.01),
    tarifaAcordada: tarifaFinal !== null,
    metodo: metodo === "efectivo" || metodo === "yape" || metodo === "plin" ? metodo : null,
    pagaCon: efectivo ? importeValido(viaje.paga_con, 0.01) : null,
    vuelto: efectivo ? importeValido(viaje.vuelto_estimado, 0) : null,
    estado: viaje.pago_estado === "pendiente" || viaje.pago_estado === "recibido" ? viaje.pago_estado : null,
  };
}
