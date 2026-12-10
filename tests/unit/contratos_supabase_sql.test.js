import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(process.cwd());
const migrationsDir = path.join(root, "supabase", "migrations");
const mig20261204A = fs.readFileSync(
  path.join(migrationsDir, "20261204120000_corregir_contraofertas_viajes_y_kyc.sql"),
  "utf8",
);
const mig20261204B = fs.readFileSync(
  path.join(migrationsDir, "20261204120100_seguridad_rls_indices_y_cron_push.sql"),
  "utf8",
);

test("Ninguna migración referencia tablas inexistentes public.conductores o public.pasajeros", () => {
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    assert.equal(/\bpublic\.(conductores|pasajeros)\b/.test(sql), false, `Referencia inválida en ${file}`);
  }
});

function extraerFuncion(sql, nombre) {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nombre}`);
  assert.ok(inicio !== -1, `Debe definir ${nombre}`);
  const fin = sql.indexOf("\n$$;", inicio);
  assert.ok(fin !== -1, `Debe cerrar ${nombre}`);
  return sql.slice(inicio, fin);
}

test("crear_contraoferta serializa por viaje con FOR UPDATE antes de contar ofertas", () => {
  const body = extraerFuncion(mig20261204A, "crear_contraoferta");
  const idxLock = body.search(/FROM public\.viajes[\s\S]*?FOR UPDATE/);
  const idxCount = body.indexOf("SELECT count(*) INTO v_conteo_pendientes");
  assert.ok(idxLock > 0 && idxCount > idxLock, "FOR UPDATE sobre viajes debe preceder al conteo");
  assert.match(body, /round\(p_tarifa,\s*2\)/i);
  assert.match(body, /v_en_linea IS DISTINCT FROM TRUE/);
  assert.match(body, /v_saldo_minimo/);
  assert.match(body, /ORDER BY id\s+FOR UPDATE/);
});

test("validar_disponibilidad_conductor, seleccionar_oferta_viaje, cancelar_viaje_pasajero y confirmar_pago_viaje cumplen contratos", () => {
  const trigger = extraerFuncion(mig20261204A, "validar_disponibilidad_conductor");
  assert.match(trigger, /SECURITY DEFINER/i);
  assert.match(mig20261204A, /REVOKE ALL ON FUNCTION public\.validar_disponibilidad_conductor\(\) FROM PUBLIC, anon;/);

  const seleccionar = extraerFuncion(mig20261204A, "seleccionar_oferta_viaje");
  const bloqueo = seleccionar.search(/ORDER BY id\s+FOR UPDATE/);
  const lecturaFinal = seleccionar.indexOf("SELECT * INTO v_oferta FROM public.contraofertas_viaje WHERE id = p_oferta_id;");
  assert.ok(bloqueo > 0 && lecturaFinal > bloqueo);
  assert.doesNotMatch(seleccionar, /WHERE id = p_oferta_id FOR UPDATE/);
  assert.match(seleccionar, /v_conductor_en_linea IS DISTINCT FROM TRUE/);
  assert.match(seleccionar, /v_conductor_saldo < v_saldo_minimo/);
  assert.match(seleccionar, /'estado', 'aceptado'/);

  const cancelar = extraerFuncion(mig20261204A, "cancelar_viaje_pasajero");
  assert.match(cancelar, /estado = 'cancelada'/);

  const confirmar = extraerFuncion(mig20261204A, "confirmar_pago_viaje");
  assert.match(confirmar, /v_viaje\.pago_estado IS DISTINCT FROM 'pendiente'/);
  assert.match(confirmar, /'ya_confirmado', true/);
  assert.match(confirmar, /actualizado_en = now\(\)/);

  const pasajero = extraerFuncion(mig20261204A, "obtener_pasajero_viaje");
  assert.match(pasajero, /cp\.en_linea IS TRUE/);
  assert.match(pasajero, /uc\.estado_cuenta = 'activo'/);
});

test("registrar_documento_conductor restaura subsanación/renovación KYC sin TARJETA_PROPIEDAD", () => {
  const kycHelper = extraerFuncion(mig20261204A, "archivo_kyc_disponible");
  assert.match(kycHelper, /BETWEEN 1 AND 5242880/);
  assert.match(kycHelper, /\\\.pdf\$/);
  const body = extraerFuncion(mig20261204A, "registrar_documento_conductor");
  assert.match(body, /public\.es_conductor_kyc\(\)/);
  assert.match(body, /public\.archivo_kyc_disponible\(/);
  assert.match(body, /'FOTO_VEHICULO'/);
  assert.match(body, /'DOCUMENTO_ADICIONAL'/);
  assert.equal(body.includes("TARJETA_PROPIEDAD"), false);
});

test("aceptar_viaje y finalizar_viaje conservan firma y reglas operativas", () => {
  const aceptar = extraerFuncion(mig20261204A, "aceptar_viaje");
  assert.match(aceptar, /RETURNS VOID/i);
  assert.match(aceptar, /v_cuenta_estado IS DISTINCT FROM 'activo'/);
  assert.match(aceptar, /v_en_linea IS DISTINCT FROM TRUE/);
  assert.match(aceptar, /v_saldo_minimo/);
  assert.match(aceptar, /viaje_id <> p_viaje_id\s+AND estado = 'pendiente'/);

  const finalizar = extraerFuncion(mig20261204A, "finalizar_viaje");
  assert.match(finalizar, /RETURNS VOID/i);
  assert.match(finalizar, /comision_altokke = v_comision/);
  assert.match(finalizar, /fin_viaje = COALESCE/);
  assert.match(finalizar, /v_movimiento_insertado = ROW_COUNT/);
});

test("Seguridad RLS, grants, índices únicos e idempotentes están versionados", () => {
  assert.match(mig20261204A, /REVOKE ALL ON FUNCTION public\.is_admin\(\) FROM PUBLIC, anon;/);
  assert.match(mig20261204B, /REVOKE ALL ON FUNCTION public\.procesar_transaccion_billetera/);
  assert.match(mig20261204B, /DROP FUNCTION IF EXISTS public\.solicitar_viaje\(TEXT, TEXT, NUMERIC/);
  assert.match(mig20261204B, /idx_contraoferta_activa_conductor/);
  assert.match(mig20261204B, /idx_viajes_pago_confirmado_por/);
  assert.match(mig20261204B, /idx_viajes_pasajero_creado/);
  assert.match(mig20261204B, /idx_viajes_conductor_creado/);
  assert.match(mig20261204B, /DROP INDEX IF EXISTS public\.idx_viajes_buscando_recientes;/);
  assert.match(mig20261204B, /DROP INDEX IF EXISTS public\.idx_contraofertas_viaje_estado;/);
  assert.match(mig20261204B, /es_admin_kyc\(\)/);
  assert.match(mig20261204B, /DROP POLICY IF EXISTS "Conductores ven viajes asignados o buscando"/);
  assert.match(mig20261204B, /nullif\(btrim\(v_secret\)/);
  assert.match(mig20261204B, /NOT VALID/);
  const config = fs.readFileSync(path.join(root, "supabase", "config.toml"), "utf8");
  assert.match(config, /\[functions\.procesar-push-receipts\]\s+verify_jwt = false/);
  assert.match(mig20261204B, /'x-webhook-secret'/);
});

test("Edge Functions aíslan notificación de Openpay y validan secreto en cron push", () => {
  const pushFn = fs.readFileSync(path.join(root, "supabase", "functions", "procesar-push-receipts", "index.ts"), "utf8");
  assert.match(pushFn, /autorizarCronPush/);
  assert.match(pushFn, /partirEnLotes\(/);

  const migracionPushBase = fs.readFileSync(
    path.join(migrationsDir, "20261121170000_infraestructura_notificaciones_push.sql"), "utf8",
  );
  assert.match(migracionPushBase, /pg_available_extensions/);

  const grantsDisponibilidad = mig20261204A.match(/REVOKE ALL ON FUNCTION public\.validar_disponibilidad_conductor\(\)/g) ?? [];
  assert.equal(grantsDisponibilidad.length, 1, "No duplicar REVOKE/GRANT de validar_disponibilidad_conductor");

  assert.match(mig20261204B, /altokke_service_role_key/);

  const migracionReceipts = fs.readFileSync(
    path.join(migrationsDir, "20261205120100_preparar_recibos_push.sql"), "utf8",
  );
  assert.match(pushFn, /rpc\("preparar_recibos_push"/);
  assert.match(pushFn, /rpc\("aplicar_resultados_recibos_push"/);
  assert.doesNotMatch(pushFn, /\.from\("push_receipts"\)/);
  assert.match(migracionReceipts, /IF NOT EXISTS[\s\S]+creado_en <= now\(\) - interval '15 minutes'[\s\S]+RETURN;[\s\S]+net\.http_post/);
  assert.match(migracionReceipts, /nspname = 'cron'/);
  assert.match(migracionReceipts, /p\.proname = 'alter_job'/);
  assert.match(migracionReceipts, /altokke_service_role_key/);
  assert.match(migracionReceipts, /GRANT EXECUTE ON FUNCTION public\.aplicar_resultados_recibos_push\(JSONB\) TO service_role/);

  const whFn = fs.readFileSync(path.join(root, "supabase", "functions", "openpay-webhook", "index.ts"), "utf8");
  assert.match(whFn, /verificarBasicAuthConstante/);
  assert.match(whFn, /montosIgualesCentavos/);
  const bloquesNotif = whFn.match(/try\s*\{\s*notificacion\s*=\s*await notificarPago/g) ?? [];
  assert.equal(bloquesNotif.length, 2, "Ambas ramas de webhook deben aislar notificarPago en try/catch");

  const elimFn = fs.readFileSync(path.join(root, "supabase", "functions", "finalizar-eliminacion-cuenta", "index.ts"), "utf8");
  assert.match(elimFn, /email:\s*correoInterno/);

  assert.match(mig20261204B, /chk_reclamaciones_monto_no_negativo/);
  const recRpc = extraerFuncion(mig20261204A, "registrar_reclamacion_publica");
  assert.match(recRpc, /v_monto < 0/);

  const pushEnviar = fs.readFileSync(path.join(root, "supabase", "functions", "enviar-notificacion-push", "index.ts"), "utf8");
  assert.match(pushEnviar, /enviarPushExpo/);
  assert.match(pushEnviar, /viajes_v3/);
  assert.equal(pushEnviar.includes("// @ts-nocheck"), false);

  const uploadAvatar = fs.readFileSync(path.join(root, "supabase", "functions", "upload-avatar", "index.ts"), "utf8");
  assert.match(uploadAvatar, /detectarFormatoImagen/);
  assert.match(uploadAvatar, /verificar_rate_limit/);
  assert.equal(uploadAvatar.includes("// @ts-nocheck"), false);
});

test("reportar_incidente conserva el contrato de esquema y no concede escritura directa de auditoría", () => {
  const migracion = fs.readFileSync(
    path.join(migrationsDir, "20261209000000_reportar_incidente_conductor.sql"),
    "utf8",
  );
  const esquema = fs.readFileSync(path.join(root, "supabase", "schema.sql"), "utf8");
  const funcion = extraerFuncion(migracion, "reportar_incidente");
  assert.equal(funcion, extraerFuncion(esquema.replace(/\r\n/g, "\n"), "reportar_incidente"));
  assert.match(funcion, /v_usuario_id UUID := auth\.uid\(\)/);
  assert.match(funcion, /u\.rol = 'conductor'\s+AND u\.estado_cuenta = 'activo'\s+AND cp\.estado = 'aprobado'/);
  assert.match(funcion, /WHERE id = p_viaje_id AND conductor_id = v_usuario_id/);
  assert.match(funcion, /INSERT INTO public\.auditoria_logs \(usuario_id,[\s\S]*?VALUES \(\s*v_usuario_id,/);
  assert.match(migracion, /FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(migracion, /GRANT EXECUTE ON FUNCTION public\.reportar_incidente\(TEXT, TEXT, UUID\)\s+TO authenticated;/);
  const pantalla = fs.readFileSync(
    path.join(root, "src", "features", "soporte", "screens", "conductor", "reportar-incidente.tsx"),
    "utf8",
  );
  assert.match(pantalla, /supabase\.rpc\("reportar_incidente"/);
  assert.doesNotMatch(pantalla, /auditoria_logs/);
});
