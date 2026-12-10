export function validarFortalezaPassword(password: string): { valida: boolean; mensaje?: string } {
  if (password.length < 8) return { valida: false, mensaje: "La contraseña debe tener al menos 8 caracteres." };
  const valida = /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password);
  return valida ? { valida } : { valida, mensaje: "Incluye una mayúscula, una minúscula, un número y un símbolo." };
}
