import type { Session } from "@supabase/supabase-js";
import { almacenamientoSeguro } from "@/shared/api/almacenamientoSeguro";
import { identidadSesion } from "../utils/recuperacion";

const CLAVE = "altokke.recuperacion.sesion";
let pendiente: string | null = null;

export async function marcarSesionRecuperacion(sesion: Session) {
  const identidad = identidadSesion(sesion);
  if (!identidad) throw new Error("No se pudo identificar la sesión de recuperación.");
  pendiente = identidad;
  await almacenamientoSeguro.setItem(CLAVE, identidad);
}

export async function esSesionRecuperacion(sesion: Session) {
  const identidad = identidadSesion(sesion);
  return Boolean(identidad && (pendiente === identidad || await almacenamientoSeguro.getItem(CLAVE) === identidad));
}

export async function limpiarSesionRecuperacion(sesion: Session) {
  const identidad = identidadSesion(sesion);
  if (!identidad) return;
  if (pendiente === identidad) pendiente = null;
  if (await almacenamientoSeguro.getItem(CLAVE) === identidad) await almacenamientoSeguro.removeItem(CLAVE);
}
