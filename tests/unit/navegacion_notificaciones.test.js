import assert from "node:assert/strict";
import test from "node:test";
import { obtenerIdViajeNotificacion, obtenerRutaNotificacion } from "../../src/features/notificaciones/services/navegacionNotificaciones.ts";

const viaje = "14a217c4-50cd-4b7f-a32d-73fbd040b988";
const evento = { tipo: "viaje_aceptado", destino: "viaje-activo", viaje_id: viaje };

test("abre el viaje únicamente cuando coincide con el viaje activo de la cuenta", () => {
  assert.equal(obtenerRutaNotificacion(evento, "pasajero", viaje), "/viaje-activo");
  assert.equal(obtenerRutaNotificacion(evento, "pasajero", null), "/notificaciones");
  assert.equal(obtenerRutaNotificacion(evento, "conductor", viaje), null);
  assert.equal(obtenerRutaNotificacion({ ...evento, destino: "/ruta-arbitraria" }, "pasajero", viaje), "/notificaciones");
});

test("valida ambos formatos históricos de ID y mantiene destinos seguros por rol", () => {
  assert.equal(obtenerIdViajeNotificacion({ viajeId: viaje }), viaje);
  assert.equal(obtenerIdViajeNotificacion({ viajeId: viaje, viaje_id: "otro" }), null);
  assert.equal(obtenerIdViajeNotificacion({ viaje_id: "../../" }), null);
  assert.equal(obtenerRutaNotificacion({ tipo: "nueva_solicitud" }, "pasajero"), null);
  assert.equal(obtenerRutaNotificacion({ tipo: "nueva_solicitud" }, "conductor"), "/conductor/solicitudes");
  assert.equal(obtenerRutaNotificacion({ tipo: "recarga_aprobada" }, "conductor"), "/conductor/billetera");
});
