const encoder = new TextEncoder();

export function utf8ABase64(valor: string): string {
  const bytes = encoder.encode(valor);
  let binario = "";
  for (const byte of bytes) {
    binario += String.fromCharCode(byte);
  }
  return btoa(binario);
}

export async function verificarBasicAuthConstante(
  authorization: string | null,
  webhookUser: string,
  webhookPassword: string,
): Promise<boolean> {
  if (!authorization) return false;
  const expected = `Basic ${utf8ABase64(`${webhookUser}:${webhookPassword}`)}`;

  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(authorization)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);

  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);

  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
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
