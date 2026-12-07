# Suite Profesional de Pruebas de Carga, Seguridad y Concurrencia (k6) - Altokke Móvil

Esta suite evalúa el rendimiento, la contienda de recursos y el blindaje de seguridad contra la API REST, funciones RPC y Edge Functions de **Altokke**.

---

## 1. Archivos de la Suite

| Archivo | Escenario / Propósito | VUs | Criterios de Aceptación |
| :--- | :--- | :--- | :--- |
| `tests/k6/k6_smoke_y_seguridad.js` | Ciclo de vida completo REST/RPC y 7 pruebas negativas de seguridad RLS/Auth | 1 a 2 | 100% checks de seguridad superados, `p(95) < 800ms` |
| `tests/k6/k6_concurrencia.js` | Condición de carrera en `aceptar_viaje`, idempotencia en `finalizar_viaje` y tope de 8 en `crear_contraoferta` | 15 (defecto) | Exactamente 1 ganador, 8 ofertas de conductores distintos, cierres idempotentes, 0 respuestas inesperadas, `p(95) < 800ms` |
| `tests/k6/k6_load_test.js` | Prueba de carga escalada (ramping VUs) para hora pico en Bagua | 0 a 100 | Rendimiento continuo con `p(95) < 500ms` y `p(99) < 1200ms` |

---

## 2. Variables de Entorno

Puedes definir estas variables en un archivo `.env` o pasarlas directamente por línea de comandos mediante `-e VARIABLE=valor`:

| Variable | Descripción | Valor por Defecto |
| :--- | :--- | :--- |
| `SUPABASE_URL` | URL de proyecto local o staging con datos sintéticos | `http://127.0.0.1:54321` |
| `SUPABASE_ANON_KEY` | Clave anónima pública del proyecto | `test-anon-key` |
| `PASAJERO_JWT` / `TEST_PASAJERO_JWT` | Token JWT de un usuario con rol de pasajero | `Bearer test-pasajero-jwt` |
| `CONDUCTOR_JWT` / `TEST_CONDUCTOR_JWT` | Token JWT de un usuario con rol de conductor aprobado | `Bearer test-conductor-jwt` |
| `PASAJEROS_POOL` / `PASAJERO_JWT` | Lista de JWTs de pasajeros o token único | `Bearer test-pasajero-jwt` |
| `CONDUCTORES_POOL` | Lista de JWT de usuarios conductores distintos, aprobados, en línea, con saldo operativo y sin viaje activo | `Bearer JWT_1,Bearer JWT_2,...` |
| `VIAJE_ID` | UUID en `buscando` para probar la asignación | Requerido |
| `VIAJE_FINALIZAR_ID` | UUID en `en_viaje` asignado al conductor de cierre | Requerido |
| `VIAJE_OFERTA_ID` | UUID en `buscando` sin ofertas previas, distinto de los otros dos viajes | Requerido |
| `CONDUCTOR_FINALIZAR_JWT` | JWT del conductor asignado al viaje de cierre, distinto de los conductores del pool | Requerido |
| `TARIFA_OFERTA` | Tarifa válida para el viaje de prueba de contraofertas | `4.0` |
| `VUS` | Conductores del pool que participarán. Mínimo nueve para comprobar el cupo | `15` |

---

## 3. Instrucciones de Ejecución

### Opción A: Con binario nativo de k6

```bash
# 1. Prueba de Humo y Seguridad Negativa (RLS y permisos de RPC)
k6 run tests/k6/k6_smoke_y_seguridad.js \
  -e SUPABASE_URL=http://127.0.0.1:54321 \
  -e SUPABASE_ANON_KEY="tu-anon-key" \
  -e PASAJERO_JWT="tu-jwt-pasajero" \
  -e CONDUCTOR_JWT="tu-jwt-conductor"

# 2. Prueba de Concurrencia y Condición de Carrera (15 VUs)
k6 run tests/k6/k6_concurrencia.js \
  -e SUPABASE_URL=http://127.0.0.1:54321 \
  -e SUPABASE_ANON_KEY="tu-anon-key" \
  -e CONDUCTORES_POOL="$JWT_CONDUCTORES_PRUEBA" \
  -e VIAJE_ID="uuid-del-viaje-para-asignacion" \
  -e VIAJE_OFERTA_ID="uuid-del-viaje-para-ofertas" \
  -e VIAJE_FINALIZAR_ID="uuid-del-viaje-asignado-para-cierre" \
  -e CONDUCTOR_FINALIZAR_JWT="$JWT_CONDUCTOR_DEL_CIERRE" \
  -e VUS=15

# 3. Prueba de Carga General
k6 run tests/k6/k6_load_test.js \
  -e SUPABASE_URL=http://127.0.0.1:54321 \
  -e SUPABASE_ANON_KEY="tu-anon-key"
```

### Opción B: Mediante Docker

```bash
docker run --rm -i \
  -v ${PWD}/tests/k6:/scripts \
  --network host \
  grafana/k6 run /scripts/k6_smoke_y_seguridad.js \
  -e SUPABASE_URL=http://127.0.0.1:54321 \
  -e SUPABASE_ANON_KEY="tu-anon-key"
```

---

## 4. Validaciones Específicas de Auditoría

1. **Blindaje de Viajes:**
   - Todo intento de `INSERT` directo en `public.viajes` sin pasar por `solicitar_viaje_con_servicio` es rechazado con error `42501` / `403 Forbidden`.
2. **Blindaje de Billetera:**
   - La función `procesar_transaccion_billetera` está restringida exclusivamente a `service_role`. Cualquier intento de invocación desde roles `authenticated` o `anon` es denegado con código `401` / `403`.
3. **Pugna Atómica sin Deadlocks:**
   - Bajo la prueba de 15 VUs simultáneas en `aceptar_viaje`, la sentencia `UPDATE ... WHERE estado = 'buscando' AND conductor_id IS NULL` garantiza que solo 1 transacción realiza la asignación; las otras 14 reciben una excepción limpia de `Solicitud no disponible` sin errores `500` ni bloqueos de base de datos.
4. **Idempotencia de Cierre:**
   - La RPC `finalizar_viaje` incluye cláusula `FOR UPDATE` y validación de idempotencia: cierres concurrentes no generan duplicación de comisiones en `public.billetera_movimientos` (`uq_billetera_comision_viaje`).
