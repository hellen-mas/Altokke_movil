export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export interface Payload {
  token_id?: unknown;
  amount?: unknown;
  order_id?: unknown;
  device_session_id?: unknown;
}

export interface OpenpayCharge {
  id?: string;
  status?: string;
  amount?: number;
  currency?: string;
  order_id?: string;
  error_message?: string | null;
}

export interface OpenpayError {
  error_code?: number;
  description?: string;
  category?: string;
  http_code?: number;
  error_message?: string;
}

export function responder(
  datos: Record<string, unknown>,
  status = 200,
): Response {
  return Response.json(datos, {
    status,
    headers: corsHeaders,
  });
}

export function validarMonto(monto: unknown): monto is number {
  if (typeof monto !== "number" || !Number.isFinite(monto)) {
    return false;
  }

  return (
    monto >= 1 &&
    monto <= 99999 &&
    Math.round(monto * 100) / 100 === monto
  );
}

export function validarCamposPayload(payload: Payload): {
  valido: boolean;
  error?: string;
  token_id?: string;
  amount?: number;
  order_id?: string;
  device_session_id?: string;
} {
  const { token_id, amount, order_id, device_session_id } = payload ?? {};

  if (
    typeof token_id !== "string" ||
    token_id.length < 10 ||
    token_id.length > 45 ||
    /\s/.test(token_id)
  ) {
    return { valido: false, error: "Token de Openpay inválido." };
  }

  if (!validarMonto(amount)) {
    return {
      valido: false,
      error: "El monto debe estar entre S/ 1.00 y S/ 99,999.00.",
    };
  }

  if (
    typeof order_id !== "string" ||
    !/^[A-Za-z0-9_-]{10,100}$/.test(order_id)
  ) {
    return { valido: false, error: "Identificador de orden inválido." };
  }

  if (
    typeof device_session_id !== "string" ||
    !/^[A-Za-z0-9_-]{16,64}$/.test(device_session_id)
  ) {
    return { valido: false, error: "Identificador de dispositivo inválido." };
  }

  return {
    valido: true,
    token_id,
    amount,
    order_id,
    device_session_id,
  };
}

export function utf8ABase64(valor: string): string {
  const bytes = new TextEncoder().encode(valor);
  let binario = "";
  for (const byte of bytes) {
    binario += String.fromCharCode(byte);
  }
  return btoa(binario);
}

export function montosIgualesCentavos(a: unknown, b: unknown): boolean {
  const esImporte = (valor: unknown): boolean =>
    typeof valor === "number" ||
    (typeof valor === "string" && /^\d+(?:\.\d{1,2})?$/.test(valor.trim()));
  if (!esImporte(a) || !esImporte(b)) return false;

  const numA = Number(a);
  const numB = Number(b);
  if (!Number.isFinite(numA) || !Number.isFinite(numB)) return false;
  return Math.round(numA * 100) === Math.round(numB * 100);
}

export function resolverBaseOpenpay(
  apiUrlEnv?: string,
  sandboxEnv?: string,
): string {
  const custom = apiUrlEnv?.trim();
  if (custom) return custom.replace(/\/+$/, "");
  return sandboxEnv?.trim().toLowerCase() === "false"
    ? "https://api.openpay.pe/v1"
    : "https://sandbox-api.openpay.pe/v1";
}

export async function consultarCargoOpenpay(
  baseUrl: string,
  orderId: string,
  headers: Record<string, string>,
): Promise<OpenpayCharge | null> {
  const url = `${baseUrl}/charges?order_id=${encodeURIComponent(orderId)}&limit=10`;
  const response = await fetch(url, { method: "GET", signal: AbortSignal.timeout(10000), headers });

  if (!response.ok) return null;

  const texto = await response.text();
  let data: unknown;
  try {
    data = JSON.parse(texto);
  } catch {
    return null;
  }

  if (!Array.isArray(data)) return null;

  return (
    data.find(
      (item: OpenpayCharge | null) =>
        item?.order_id === orderId && typeof item.status === "string" && item.status.toLowerCase() === "completed",
    ) ??
    data.find(
      (item: OpenpayCharge | null) => item?.order_id === orderId,
    ) ??
    null
  );
}

export async function verificarConductorAutorizado(
  supabaseAdmin: { from: (t: string) => any },
  userId: string,
  userEmail: string | undefined,
): Promise<
  | { ok: true; nombre: string; apellidos: string; telefono: string }
  | { ok: false; status: number; error: string }
> {
  const [usuarioResult, perfilResult] = await Promise.all([
    supabaseAdmin
      .from("usuarios")
      .select("rol, nombre, apellidos, telefono, estado_cuenta")
      .eq("id", userId)
      .maybeSingle(),
    supabaseAdmin
      .from("conductores_perfil")
      .select("estado")
      .eq("usuario_id", userId)
      .maybeSingle(),
  ]);

  if (usuarioResult.error || perfilResult.error) {
    return { ok: false, status: 500, error: "No se pudo verificar el perfil del conductor." };
  }

  const usuario = usuarioResult.data as {
    rol?: string;
    nombre?: string;
    apellidos?: string;
    telefono?: string;
    estado_cuenta?: string;
  } | null;
  const perfil = perfilResult.data as { estado?: string } | null;

  if (
    usuario?.rol !== "conductor" ||
    usuario.estado_cuenta !== "activo" ||
    String(perfil?.estado) !== "aprobado"
  ) {
    return { ok: false, status: 403, error: "El conductor no está autorizado para recargar." };
  }

  const nombre = usuario.nombre?.trim();
  const apellidos = usuario.apellidos?.trim();
  if (!userEmail || !nombre || !apellidos || !usuario.telefono || /^sin numero/i.test(usuario.telefono.trim())) {
    return { ok: false, status: 400, error: "Faltan datos del conductor para procesar el pago." };
  }

  const telefono = usuario.telefono.replace(/\D/g, "");
  if (telefono.length < 7 || telefono.length > 15) {
    return { ok: false, status: 400, error: "El teléfono registrado no es válido." };
  }

  return { ok: true, nombre, apellidos, telefono };
}

export type ResolucionCargo =
  | { kind: "cargo"; cargo: OpenpayCharge }
  | { kind: "response"; response: Response };

export async function resolverCargoOpenpay(params: {
  intento: { duplicada?: boolean; estado?: string };
  baseUrl: string;
  headers: Record<string, string>;
  token_id: string;
  amount: number;
  order_id: string;
  device_session_id: string;
  customer: { name: string; last_name: string; phone_number: string; email?: string };
  supabaseAdmin: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }> };
  userId: string;
}): Promise<ResolucionCargo> {
  const { intento, baseUrl, headers, token_id, amount, order_id, device_session_id, customer, supabaseAdmin, userId } = params;
  const consultar = () => consultarCargoOpenpay(baseUrl, order_id, headers);

  if (intento.duplicada === true) {
    if (intento.estado === "completado") {
      return { kind: "response", response: responder({ ok: true, estado: "completado", duplicada: true, mensaje: "Esta recarga ya fue acreditada." }) };
    }
    if (intento.estado === "fallido") {
      return { kind: "response", response: responder({ ok: false, estado: "fallido", error: "Este intento de recarga ya fue rechazado." }, 402) };
    }
    try {
      const cargo = await consultar();
      if (cargo) return { kind: "cargo", cargo };
      return { kind: "response", response: responder({ ok: true, estado: "pendiente", mensaje: "La orden sigue pendiente de conciliación. No repitas el pago." }) };
    } catch {
      return { kind: "response", response: responder({ ok: true, estado: "pendiente", mensaje: "No se pudo verificar todavía el cargo anterior." }) };
    }
  }

  try {
    const chargeResponse = await fetch(`${baseUrl}/charges`, {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers,
      body: JSON.stringify({
        source_id: token_id,
        method: "card",
        amount: Number(amount.toFixed(2)),
        currency: "PEN",
        description: "Recarga de billetera ALTOKKE",
        order_id,
        device_session_id,
        customer,
      }),
    });
    const responseText = await chargeResponse.text();
    let chargeData: unknown = null;
    try {
      chargeData = responseText ? JSON.parse(responseText) : null;
    } catch {
      chargeData = null;
    }

    if (chargeResponse.ok && chargeData && typeof chargeData === "object") {
      return { kind: "cargo", cargo: chargeData as OpenpayCharge };
    }

    const errorData = (chargeData && typeof chargeData === "object" ? chargeData : {}) as OpenpayError;
    let cargoExistente: OpenpayCharge | null = null;
    try {
      cargoExistente = await consultar();
    } catch {
      cargoExistente = null;
    }
    if (cargoExistente) return { kind: "cargo", cargo: cargoExistente };

    const rechazoExplicito = [400, 402, 422].includes(chargeResponse.status) &&
      typeof errorData.error_code === "number" && Number.isFinite(errorData.error_code);
    if (!rechazoExplicito) {
      return { kind: "response", response: responder({ ok: true, estado: "pendiente", order_id, mensaje: "No se pudo confirmar el resultado. No repitas el pago." }) };
    }

    const { error: falloErr } = await supabaseAdmin.rpc("fallar_intento_recarga_openpay", { p_conductor_id: userId, p_order_id: order_id });
    if (falloErr) {
      return { kind: "response", response: responder({ ok: true, estado: "pendiente", order_id, mensaje: "La orden sigue pendiente de conciliación." }) };
    }
    return { kind: "response", response: responder({ ok: false, estado: "fallido", error: errorData.description || "Openpay rechazó el pago.", codigo: errorData.error_code }, 402) };
  } catch (networkError) {
    console.error("[OPENPAY] Error de comunicación:", networkError);
    try {
      const cargo = await consultar();
      if (cargo) return { kind: "cargo", cargo };
      return { kind: "response", response: responder({ ok: true, estado: "pendiente", order_id, mensaje: "El cargo requiere conciliación antes de volver a intentar." }) };
    } catch {
      return { kind: "response", response: responder({ ok: true, estado: "pendiente", order_id, mensaje: "No se pudo confirmar el resultado. No repitas el pago." }) };
    }
  }
}
