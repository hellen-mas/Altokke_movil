// Qué se puede guardar en el celular mientras el conductor llena su registro.
// Es una lista de lo PERMITIDO: un campo nuevo no se guarda salvo que se agregue aquí.
// Nunca DNI, contraseñas, fotos, selfie ni documentos.
export const CAMPOS_BORRADOR = [
  "correo",
  "telefono",
  "placa",
  "marca",
  "modelo",
  "anio",
  "color",
  "capacidad",
] as const;

type CampoBorrador = (typeof CAMPOS_BORRADOR)[number];

export function borradorSeguro<T extends Record<CampoBorrador, string>>(estado: T) {
  return Object.fromEntries(CAMPOS_BORRADOR.map((campo) => [campo, estado[campo]])) as Record<
    CampoBorrador,
    string
  >;
}

/** true si lo guardado trae algo escrito. */
export function hayBorrador(guardado: unknown): boolean {
  const datos = (guardado ?? {}) as Partial<Record<CampoBorrador, string>>;
  return CAMPOS_BORRADOR.some((campo) => Boolean(datos[campo]));
}
