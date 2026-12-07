const LIMITE = 5;
const BLOQUEO_MS = 5 * 60 * 1000;
const REENVIO_MS = 58000;
export const correoRecuperacion = (correo = "") => correo.trim().toLowerCase();

export function crearLimitesOtp(ahora = Date.now) {
  const estados = new Map<string, { fallos: number; bloqueo: number; reenvio: number; actualizado: number }>();

  function leer(correo: string) {
    const instante = ahora();
    const clave = correoRecuperacion(correo);
    const anterior = estados.get(clave);
    if (!anterior || (anterior.bloqueo > 0 && anterior.bloqueo <= instante) ||
        (!anterior.bloqueo && anterior.actualizado + BLOQUEO_MS <= instante)) {
      const renovado = { fallos: 0, bloqueo: 0, reenvio: anterior?.reenvio ?? 0, actualizado: instante };
      estados.delete(clave);
      estados.set(clave, renovado);
      if (estados.size > 50) {
        const primera = estados.keys().next();
        if (!primera.done) estados.delete(primera.value);
      }
      return renovado;
    }
    return anterior;
  }

  return {
    estado(correo: string) {
      const limite = leer(correo);
      return {
        restantes: Math.max(0, LIMITE - limite.fallos),
        bloqueo: Math.max(0, Math.ceil((limite.bloqueo - ahora()) / 1000)),
        segundos: Math.max(0, Math.ceil((limite.reenvio - ahora()) / 1000)),
      };
    },
    registrarEnvio(correo: string) { leer(correo).reenvio = ahora() + REENVIO_MS; },
    registrarFallo(correo: string) {
      const actual = leer(correo);
      actual.fallos++;
      actual.actualizado = ahora();
      if (actual.fallos >= LIMITE) actual.bloqueo = ahora() + BLOQUEO_MS;
    },
    completar(correo: string) { estados.delete(correoRecuperacion(correo)); },
  };
}
export const limitesOtp = crearLimitesOtp();

export function identidadSesion(sesion: { access_token: string; user: { id: string } }) {
  try {
    const carga = sesion.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const datos: unknown = JSON.parse(globalThis.atob(carga.padEnd(Math.ceil(carga.length / 4) * 4, "=")));
    return datos && typeof datos === "object" && "session_id" in datos &&
      typeof datos.session_id === "string" && datos.session_id ? `${sesion.user.id}:${datos.session_id}` : null;
  } catch {
    return null;
  }
}
