import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';
import { Trend, Rate, Counter } from 'k6/metrics';

// ============================================================================
// CONFIGURACIÓN DE CONCURRENCIA
// ============================================================================
const BASE_URL = __ENV.SUPABASE_URL || 'http://127.0.0.1:54321';
const ANON_KEY = __ENV.SUPABASE_ANON_KEY || 'test-anon-key';
const VIAJE_ID_CONCURRENTE = __ENV.VIAJE_ID;
const VIAJE_OFERTA_ID = __ENV.VIAJE_OFERTA_ID;
const VIAJE_FINALIZAR_ID = __ENV.VIAJE_FINALIZAR_ID;

// Cantidad de VUs por defecto: 15 mototaxis en pugna simultánea
const CANTIDAD_VUS = Number(__ENV.VUS) || 15;

function formatearBearer(token) {
  const t = (token || '').trim();
  if (!t) return 'Bearer token-default';
  return t.startsWith('Bearer ') ? t : `Bearer ${t}`;
}

// Inicialización de pool de tokens para simular conductores independientes
function inicializarPoolConductores() {
  const rawPool = __ENV.CONDUCTORES_POOL;
  if (rawPool && rawPool.trim()) {
    const tokens = rawPool.split(',').map((t) => formatearBearer(t)).filter(Boolean);
    if (tokens.length > 0) return tokens;
  }
  const tokenUnico = __ENV.CONDUCTOR_JWT || __ENV.TEST_CONDUCTOR_JWT || 'Bearer JWT_CONDUCTOR_TEST';
  return [formatearBearer(tokenUnico)];
}

const POOL_CONDUCTORES = inicializarPoolConductores();

function obtenerTokenConductor() {
  return POOL_CONDUCTORES[exec.scenario.iterationInTest];
}

export function setup() {
  if (!VIAJE_ID_CONCURRENTE || !VIAJE_FINALIZAR_ID || !VIAJE_OFERTA_ID || !__ENV.CONDUCTOR_FINALIZAR_JWT) {
    throw new Error('Configura tres viajes de prueba distintos y JWT del conductor dueño del cierre.');
  }
  if (new Set([VIAJE_ID_CONCURRENTE, VIAJE_FINALIZAR_ID, VIAJE_OFERTA_ID]).size !== 3) {
    throw new Error('Los escenarios de concurrencia requieren viajes independientes.');
  }
  const participantes = POOL_CONDUCTORES.slice(0, CANTIDAD_VUS);
  if (CANTIDAD_VUS < 9 || participantes.length !== CANTIDAD_VUS || new Set(participantes).size !== CANTIDAD_VUS) {
    throw new Error('El ensayo del límite requiere al menos nueve sesiones distintas de conductores.');
  }
}

// Métricas de observabilidad de concurrencia
const duracionAceptarViaje = new Trend('altokke_concurrencia_aceptar_ms');
const duracionFinalizarViaje = new Trend('altokke_concurrencia_finalizar_ms');
const asignacionesGanadas = new Counter('altokke_asignaciones_ganadas_total');
const contraofertasAceptadas = new Counter('altokke_contraofertas_aceptadas_total');
const rechazosLimpiosCarrera = new Counter('altokke_rechazos_limpios_400_409_total');
const respuestasInesperadas = new Counter('altokke_respuestas_inesperadas_total');
const tasaLogicaValida = new Rate('altokke_tasa_logica_valida');

export const options = {
  scenarios: {
    // 1. Pugna simultánea de 15 conductores intentando tomar el mismo viaje
    carrera_aceptar_viaje: {
      executor: 'per-vu-iterations',
      vus: CANTIDAD_VUS,
      iterations: 1,
      startTime: '35s',
      maxDuration: '30s',
      exec: 'testPugnaAceptarViaje',
    },
    // 2. Intentos concurrentes de finalizar el mismo viaje (prueba de idempotencia)
    concurrencia_finalizar_viaje: {
      executor: 'per-vu-iterations',
      vus: Math.min(CANTIDAD_VUS, 5),
      iterations: 1,
      startTime: '70s',
      maxDuration: '30s',
      exec: 'testConcurrenciaFinalizarViaje',
    },
    // 3. Pugna simultánea de contraofertas (verifica tope de 8 ofertas por viaje)
    carrera_crear_contraoferta: {
      executor: 'per-vu-iterations',
      vus: CANTIDAD_VUS,
      iterations: 1,
      maxDuration: '30s',
      exec: 'testConcurrenciaContraoferta',
    },
  },
  thresholds: {
    // Thresholds estrictos definidos en auditoría
    http_req_duration: ['p(95)<800'],
    altokke_tasa_logica_valida: ['rate==1.0'], // 0% tasa de fallos de lógica de negocio
    altokke_respuestas_inesperadas_total: ['count==0'], // Ningún error 500 o respuesta no controlada
    altokke_asignaciones_ganadas_total: ['count==1'], // Exactamente un ganador en la carrera
    altokke_contraofertas_aceptadas_total: ['count==8'],
  },
};

// ============================================================================
// ESCENARIO 1: PUGNA SIMULTÁNEA EN aceptar_viaje (RACE CONDITION)
// Exactamente 1 conductor debe ganar (200), los N-1 restantes reciben rechazo limpio (400/409)
// ============================================================================
export function testPugnaAceptarViaje() {
  const tokenConductor = obtenerTokenConductor();

  const headers = {
    'apikey': ANON_KEY,
    'Authorization': tokenConductor,
    'Content-Type': 'application/json',
  };

  const payload = JSON.stringify({
    p_viaje_id: VIAJE_ID_CONCURRENTE,
  });

  const res = http.post(
    `${BASE_URL}/rest/v1/rpc/aceptar_viaje`,
    payload,
    { headers, responseCallback: http.expectedStatuses(200, 204, 400, 409) }
  );

  duracionAceptarViaje.add(res.timings.duration);

  // Estados aceptables bajo alta contienda concurrente:
  // - 200 OK: Ganó la asignación atómica (1 único ganador)
  // - 400 / 409: Rechazo limpio y controlado ("Solicitud no disponible" o viaje ya tomado)
  const esGanador = res.status === 200 || res.status === 204;
  const esRechazoLimpio = (res.status === 400 || res.status === 409) &&
    typeof res.body === 'string' && res.body.includes('Solicitud no disponible');

  if (esGanador) {
    asignacionesGanadas.add(1);
    tasaLogicaValida.add(true);
  } else if (esRechazoLimpio) {
    rechazosLimpiosCarrera.add(1);
    tasaLogicaValida.add(true);
  } else {
    // 500 Internal Server Error o bloqueo no controlado
    respuestasInesperadas.add(1);
    tasaLogicaValida.add(false);
    console.error(`[CONCURRENCY FAILURE VU ${__VU}] Código inesperado: ${res.status} Body: ${res.body}`);
  }

  check(res, {
    'aceptar_viaje: éxito o rechazo de asignación': () => esGanador || esRechazoLimpio,
  });
}

// ============================================================================
// ESCENARIO 2: CONCURRENCIA EN finalizar_viaje (IDEMPOTENCIA Y PROTECCIÓN CONTABLE)
// Múltiples solicitudes simultáneas no duplican comisiones ni generan doble asiento
// ============================================================================
export function testConcurrenciaFinalizarViaje() {
  const tokenConductor = formatearBearer(__ENV.CONDUCTOR_FINALIZAR_JWT);
  const viajeFinalizarId = VIAJE_FINALIZAR_ID;

  const headers = {
    'apikey': ANON_KEY,
    'Authorization': tokenConductor,
    'Content-Type': 'application/json',
  };

  const payload = JSON.stringify({
    p_viaje_id: viajeFinalizarId,
  });

  const res = http.post(
    `${BASE_URL}/rest/v1/rpc/finalizar_viaje`,
    payload,
    { headers }
  );

  duracionFinalizarViaje.add(res.timings.duration);

  // La RPC devuelve void tanto al cerrar como en una repetición del conductor asignado.
  const esValido = res.status === 200 || res.status === 204;

  if (esValido) {
    tasaLogicaValida.add(true);
  } else {
    respuestasInesperadas.add(1);
    tasaLogicaValida.add(false);
    console.error(`[IDEMPOTENCY FAILURE VU ${__VU}] Código inesperado al finalizar: ${res.status} Body: ${res.body}`);
  }

  check(res, {
    'finalizar_viaje: respuesta idempotente y sin error 500': (r) => esValido,
  });
}

export function testConcurrenciaContraoferta() {
  const tokenConductor = obtenerTokenConductor();
  const viajeOfertaId = VIAJE_OFERTA_ID;

  const res = http.post(
    `${BASE_URL}/rest/v1/rpc/crear_contraoferta`,
    JSON.stringify({
      p_viaje_id: viajeOfertaId,
      p_tarifa: Number(__ENV.TARIFA_OFERTA) || 4.0,
      p_tiempo_llegada_min: 3,
    }),
    {
      headers: {
        'apikey': ANON_KEY,
        'Authorization': tokenConductor,
        'Content-Type': 'application/json',
      },
      responseCallback: http.expectedStatuses(200, 400),
    }
  );

  const cupoAlcanzado = res.status === 400 &&
    typeof res.body === 'string' && res.body.includes('límite máximo de ofertas');
  if (res.status === 200) {
    contraofertasAceptadas.add(1);
    tasaLogicaValida.add(true);
  } else if (cupoAlcanzado) {
    tasaLogicaValida.add(true);
  } else {
    respuestasInesperadas.add(1);
    tasaLogicaValida.add(false);
  }

  check(res, {
    'crear_contraoferta concurrente: 200 dentro del cupo o 400 al superar 8': (r) => r.status === 200 || cupoAlcanzado,
  });
}

export default function () {
  testPugnaAceptarViaje();
}
