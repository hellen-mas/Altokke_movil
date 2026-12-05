import { compararEnTiempoConstante } from "../_shared/seguridad.ts";

export async function autorizarCronPush(
  req: Request,
  serviceRoleKey: string | undefined,
  webhookSecret: string | undefined,
): Promise<boolean> {
  const authHeader = req.headers.get("Authorization");
  const secretoHeader = req.headers.get("x-webhook-secret");

  if (webhookSecret && await compararEnTiempoConstante(secretoHeader, webhookSecret)) {
    return true;
  }

  if (serviceRoleKey && await compararEnTiempoConstante(authHeader, `Bearer ${serviceRoleKey}`)) {
    return true;
  }

  return false;
}
