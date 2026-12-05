import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const modulo = (codigo) => `data:text/javascript,${encodeURIComponent(codigo)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const alias = {
      "@/shared/api/almacenamientoSeguro": modulo(
        "export const almacenamientoSeguro = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };"
      ),
      "@/features/pasajeros/services/pasajeroService": modulo(
        "export const pasajeroService = { guardarPreferencias: async () => { throw new Error('Error de prueba'); } };"
      ),
      "@/shared/utils/formato": new URL("../../src/shared/utils/formato.ts", import.meta.url).href,
    };
    return nextResolve(alias[specifier] ?? (specifier === "../types/notificaciones"
      ? "../types/notificaciones.ts"
      : specifier), context);
  },
});
const { useNotificacionesStore, cargarHistorialNotificaciones } =
  await import("../../src/features/notificaciones/store/notificacionesStore.ts");
hooks.deregister();
await cargarHistorialNotificaciones;

test("limita el historial a 50 eventos sin duplicar ni marcar como leído un evento nuevo", () => {
  const store = useNotificacionesStore.getState();
  store.activarCuenta("prueba-a");
  for (let i = 0; i < 51; i++) store.procesarEstadoViaje(`viaje-${i}`, "aceptado");
  store.procesarEstadoViaje("viaje-50", "aceptado");
  const historial = useNotificacionesStore.getState().notificaciones;
  assert.equal(historial.length, 50);
  assert.equal(historial[0].viajeId, "viaje-50");
  assert.equal(historial[0].leida, false);
  assert.equal(historial.filter((item) => item.viajeId === "viaje-50").length, 1);
});

test("revierte una preferencia fallida y limpia los datos al cambiar de cuenta", async () => {
  const store = useNotificacionesStore.getState();
  store.activarCuenta("prueba-b");
  const anterior = useNotificacionesStore.getState().preferencias.viaje;
  await assert.rejects(store.actualizarPreferencia("viaje", !anterior, "prueba-b"));
  assert.equal(useNotificacionesStore.getState().preferencias.viaje, anterior);
  store.procesarEstadoViaje("viaje-cuenta-b", "aceptado");
  store.activarCuenta("prueba-c");
  assert.equal(useNotificacionesStore.getState().notificaciones.some((item) => item.viajeId), false);
  store.limpiarNotificaciones();
  assert.equal(useNotificacionesStore.getState().usuarioId, null);
  assert.deepEqual(useNotificacionesStore.getState().notificaciones, []);
});
