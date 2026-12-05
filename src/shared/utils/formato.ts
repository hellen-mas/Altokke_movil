/**
 * Utilidades globales de formateo (Moneda Peruana y Fechas)
 */

export function formatearSoles(monto: number | null | undefined): string {
  return typeof monto === "number" && Number.isFinite(monto) ? `S/ ${monto.toFixed(2)}` : "Monto no disponible";
}

const formatoLima = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  hourCycle: "h23",
  weekday: "short",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function partesLima(fecha: Date) {
  if (!Number.isFinite(fecha.getTime())) return null;
  return Object.fromEntries(formatoLima.formatToParts(fecha).map(({ type, value }) => [type, value]));
}

export function formatearHora(fecha: Date): string {
  const partes = partesLima(fecha);
  if (!partes) return "Hora no disponible";
  const horas = Number(partes.hour);
  const minutos = partes.minute;
  const sufijo = horas >= 12 ? "p. m." : "a. m.";
  return `${horas % 12 || 12}:${minutos} ${sufijo}`;
}

const MESES_CORTO = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "set", "oct", "nov", "dic"
];

export function formatearFechaHora(fecha: Date, estilo: "corto" | "historial" = "corto"): string {
  const partes = partesLima(fecha);
  if (!partes) return "Fecha no disponible";
  const mes = MESES_CORTO[Number(partes.month) - 1];
  const hora = formatearHora(fecha);
  if (estilo === "historial") {
    const dia = partes.weekday.replace(/\.$/, "");
    return `${dia[0].toUpperCase()}${dia.slice(1)}, ${partes.day} ${mes} ${partes.year} • ${hora}`;
  }
  return `${partes.day} ${mes}, ${hora}`;
}
