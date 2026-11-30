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
    token_id.length > 45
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
    device_session_id.length !== 32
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

export async function consultarCargoOpenpay(
  baseUrl: string,
  orderId: string,
  headers: Record<string, string>,
): Promise<OpenpayCharge | null> {
  const url = `${baseUrl}/charges?order_id=${encodeURIComponent(orderId)}&limit=10`;
  const response = await fetch(url, { method: "GET", signal: AbortSignal.timeout(10000), headers });

  if (!response.ok) return null;

  const data: unknown = await response.json();

  if (!Array.isArray(data)) return null;

  return (
    data.find(
      (item: OpenpayCharge) => item.order_id === orderId,
    ) ?? null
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

  if (!userEmail || !usuario.nombre || !usuario.apellidos || !usuario.telefono) {
    return { ok: false, status: 400, error: "Faltan datos del conductor para procesar el pago." };
  }

  const telefono = usuario.telefono.replace(/\D/g, "");
  if (telefono.length < 7 || telefono.length > 15) {
    return { ok: false, status: 400, error: "El teléfono registrado no es válido." };
  }

  return { ok: true, nombre: usuario.nombre, apellidos: usuario.apellidos, telefono };
}
