// Reglas de las recargas: qué hacer con una orden anterior y qué decirle al conductor.

export type DecisionOrden = "nueva" | "informar_anterior" | "reintentar_misma" | "bloquear";

/**
 * pendiente = orden guardada en el celular; estadoRegistrado = cómo figura en la billetera.
 * Mientras una orden no esté confirmada, no se crea otra.
 */
export function decidirOrden(
  pendiente: { monto: number } | null,
  estadoRegistrado: string | null,
  montoNuevo: number
): DecisionOrden {
  if (!pendiente) return "nueva";
  if (estadoRegistrado === "completado" || estadoRegistrado === "fallido") return "informar_anterior";
  return pendiente.monto === montoNuevo ? "reintentar_misma" : "bloquear";
}

/** "anterior" = el resultado es de una orden previa, no del intento que se acaba de hacer. */
export function textoResultadoRecarga(
  resultado: { estado: string; monto: number; anterior: boolean; mensaje?: string },
  saldoActualizado: boolean
): { titulo: string; mensaje: string } {
  const { estado, anterior } = resultado;
  const soles = `S/ ${resultado.monto.toFixed(2)}`;
  const cual = anterior ? `tu recarga anterior de ${soles}` : `tu recarga de ${soles}`;
  const sinSaldo = saldoActualizado
    ? ""
    : " No pudimos actualizar el saldo en pantalla: desliza hacia abajo en la billetera.";

  if (estado === "completado") {
    return {
      titulo: anterior ? "Recarga anterior confirmada" : "Recarga confirmada",
      mensaje: `Se acreditó ${cual}.${anterior ? " No se hizo un cobro nuevo." : ""}${sinSaldo}`,
    };
  }
  if (estado === "fallido") {
    return {
      titulo: anterior ? "La recarga anterior no se aprobó" : "Recarga rechazada",
      mensaje: `No se aprobó ${cual}. ${resultado.mensaje ?? "No se acreditó ningún saldo."}`,
    };
  }
  if (estado === "pago_aprobado_pendiente_acreditacion") {
    return {
      titulo: "Pago aprobado, falta acreditar",
      mensaje: `El pago de ${soles} fue aprobado, pero todavía no está en tu saldo. No lo repitas.`,
    };
  }
  return {
    titulo: "Recarga pendiente",
    mensaje: `Todavía no se confirma ${cual}. No inicies otra: revisa el historial en unos minutos.`,
  };
}
