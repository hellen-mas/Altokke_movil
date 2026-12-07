// Reglas de las solicitudes del conductor. Funciones sin React para probarlas con node --test.

/**
 * Cerrojo inmediato contra el doble toque. Un useState no basta: cambia recién
 * en el siguiente render y el segundo toque puede llegar antes.
 */
export function crearCerrojo() {
  let ocupado = false;
  return {
    tomar(): boolean {
      if (ocupado) return false;
      ocupado = true;
      return true;
    },
    soltar() {
      ocupado = false;
    },
  };
}

/** Guarda un aviso en espera (sin GPS o sin red) sin repetir el mismo viaje. */
export function encolarSinDuplicar<T extends { new: Record<string, unknown> }>(
  cola: T[],
  evento: T,
  maximo = 25
): void {
  if (cola.some((pendiente) => pendiente.new.id === evento.new.id)) return;
  if (cola.length >= maximo) cola.shift();
  cola.push(evento);
}

/** Convierte el error del servidor o de la red en un texto que el conductor entienda. */
export function mensajeParaConductor(mensaje: string | undefined, porDefecto: string): string {
  if (!mensaje) return porDefecto;
  if (/network request failed|failed to fetch|timeout/i.test(mensaje)) {
    return "Sin conexión. Revisa tu internet e inténtalo de nuevo.";
  }
  if (mensaje.includes("Solicitud no disponible")) {
    return "Esta carrera ya fue tomada o cancelada.";
  }
  return mensaje;
}
