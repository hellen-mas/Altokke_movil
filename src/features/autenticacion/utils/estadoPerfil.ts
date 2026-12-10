export function normalizarTelefonoPeruano(entrada: string) {
  const compacto = entrada.trim().replace(/[\s()-]/g, "");
  return compacto.replace(/^\+51(?=9\d{8}$)|^51(?=9\d{8}$)/, "");
}

export function resolverPerfilAcceso(perfil: { rol: unknown; dni: unknown } | null, fallo: unknown) {
  if (fallo) return { tipo: "error" } as const;
  if (!perfil || (perfil.rol !== "pasajero" && perfil.rol !== "conductor") ||
      typeof perfil.dni !== "string" || !/^\d{8}$/.test(perfil.dni)) return { tipo: "incompleto" } as const;
  return { tipo: "valido", rol: perfil.rol } as const;
}

export class ErrorCuenta extends Error {}
