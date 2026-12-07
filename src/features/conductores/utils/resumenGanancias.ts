// Cuentas de ganancias por periodo, siempre en la hora de Perú (UTC-5, sin horario de verano).

const DESFASE_LIMA_MS = 5 * 60 * 60 * 1000;

export interface ViajeGanancia {
  tarifa_final: number | null;
  tarifa_estimada: number | null;
  finalizado_en: string | null;
  creado_en: string;
}

/** Instante en que empiezan hoy, esta semana (lunes) y este mes en Perú. */
export function inicioDePeriodos(ahora: Date) {
  // Al restar el desfase, los métodos getUTC* devuelven la fecha que se ve en Perú
  const lima = new Date(ahora.getTime() - DESFASE_LIMA_MS);
  const anio = lima.getUTCFullYear();
  const mes = lima.getUTCMonth();
  const dia = lima.getUTCDate();
  const diasDesdeLunes = (lima.getUTCDay() + 6) % 7;
  const medianoche = (m: number, d: number) => new Date(Date.UTC(anio, m, d) + DESFASE_LIMA_MS);

  return {
    hoy: medianoche(mes, dia),
    semana: medianoche(mes, dia - diasDesdeLunes),
    mes: medianoche(mes, 1),
  };
}

export function resumirViajes(viajes: ViajeGanancia[], ahora: Date) {
  const inicio = inicioDePeriodos(ahora);
  let totalHoy = 0;
  let viajesCompletadosHoy = 0;
  let totalSemana = 0;
  let viajesSemana = 0;
  let totalMes = 0;
  const porDia = [0, 0, 0, 0, 0, 0, 0]; // lunes a domingo de la semana actual

  for (const viaje of viajes) {
    const fecha = new Date(viaje.finalizado_en ?? viaje.creado_en);
    const monto = Number(viaje.tarifa_final ?? viaje.tarifa_estimada ?? 0);

    if (fecha >= inicio.mes) totalMes += monto;
    if (fecha >= inicio.semana) {
      totalSemana += monto;
      viajesSemana += 1;
      const diaEnPeru = new Date(fecha.getTime() - DESFASE_LIMA_MS).getUTCDay();
      porDia[(diaEnPeru + 6) % 7] += monto;
    }
    if (fecha >= inicio.hoy) {
      totalHoy += monto;
      viajesCompletadosHoy += 1;
    }
  }

  return {
    totalHoy,
    viajesCompletadosHoy,
    totalSemana,
    totalMes,
    promedioPorViaje: viajesSemana > 0 ? totalSemana / viajesSemana : 0,
    porDia,
  };
}
