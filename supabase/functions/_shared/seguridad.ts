const encoder = new TextEncoder();

export async function compararEnTiempoConstante(
  recibido: string | null | undefined,
  esperado: string | null | undefined,
): Promise<boolean> {
  if (!recibido || !esperado) return false;

  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(recibido)),
    crypto.subtle.digest("SHA-256", encoder.encode(esperado)),
  ]);

  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);

  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export function partirEnLotes<T>(items: T[], tamano = 100): T[][] {
  const grupos: T[][] = [];
  for (let i = 0; i < items.length; i += tamano) {
    grupos.push(items.slice(i, i + tamano));
  }
  return grupos;
}

export async function calcularSha256Hex(texto: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(texto));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function obtenerIpCliente(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "127.0.0.1"
  );
}

export function esOrigenWebReal(req: Request): boolean {
  const originHeader = req.headers.get("origin") || req.headers.get("referer") || "";
  if (!originHeader || originHeader.startsWith("file:")) return false;
  try {
    const parsed = new URL(originHeader);
    return parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1";
  } catch {
    return true;
  }
}

export async function validarTurnstile(
  secret: string,
  token: string,
  remoteip: string,
  comoForm = false,
): Promise<{ ok: boolean; status: number; error?: string }> {
  const respuesta = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    signal: AbortSignal.timeout(5000),
    headers: comoForm ? undefined : { "Content-Type": "application/json" },
    body: comoForm
      ? new URLSearchParams({ secret, response: token, remoteip })
      : JSON.stringify({ secret, response: token, remoteip }),
  });

  if (!respuesta.ok) {
    return { ok: false, status: 502, error: "Error de verificación anti-bot en el servidor." };
  }

  const texto = await respuesta.text();
  try {
    const data = JSON.parse(texto) as { success?: boolean };
    if (!data?.success) {
      return { ok: false, status: 403, error: "Validación anti-bot (Turnstile) fallida." };
    }
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 502, error: "Respuesta inválida del verificador anti-bot." };
  }
}
