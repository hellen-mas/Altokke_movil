// 1. edad - calcula mayoria de edad
export function interpretarFechaNacimiento(fecha: Date | string): Date | null {
  if (typeof fecha !== "string") return Number.isFinite(fecha.getTime()) ? fecha : null;
  const partes = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(fecha);
  if (!partes) return null;
  const [, anio, mes, dia] = partes;
  const literal = `${anio}-${mes}-${dia}`;
  const local = new Date(`${literal}T00:00:00`);
  if (local.getFullYear() !== Number(anio) || local.getMonth() + 1 !== Number(mes) ||
      local.getDate() !== Number(dia)) return null;
  const resultado = fecha === literal ? local : new Date(fecha);
  return Number.isFinite(resultado.getTime()) ? resultado : null;
}

export function calcularEdad(fecha: Date | string, hoy = new Date()): number {
  const d = interpretarFechaNacimiento(fecha);
  if (!d) return 0;
  let edad = hoy.getFullYear() - d.getFullYear();
  const m = hoy.getMonth() - d.getMonth();
  return (m < 0 || (m === 0 && hoy.getDate() < d.getDate())) ? edad - 1 : edad;
}

// 2. dni - deja solo 8 numeros
export const sanitizarDNI = (texto: string) => texto.replace(/\D/g, "").slice(0, 8);

// 3. telefono - quita el +51 y deja 9 numeros
export const sanitizarTelefono = (texto: string) => {
  const digitos = texto.replace(/\D/g, "");
  const sinPrefijo =
    digitos.length > 9 && digitos.startsWith("51") ? digitos.slice(2) : digitos;
  return sinPrefijo.slice(0, 9);
};

export const esDNIValido = (dni: string) => /^\d{8}$/.test(dni);
export const esTelefonoValido = (tel: string) => /^9\d{8}$/.test(tel);
