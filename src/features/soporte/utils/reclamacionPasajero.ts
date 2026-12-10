export type TipoDocumento = "DNI" | "CE" | "OTRO";
export type TipoReclamacion = "reclamo" | "queja";
export const PLAZO_RECLAMACIONES = "Plazo de respuesta informado por el Libro: máximo 15 días hábiles.";

type Datos = {
  tipoReclamo: TipoReclamacion; tipoDoc: TipoDocumento; numDoc: string; nombreCompleto: string;
  email: string; telefono: string; direccion: string; montoReclamado: string;
  descripcionHechos: string; pedidoConcreto: string;
};

export function prepararReclamacion(entrada: Datos) {
  const datos = {
    ...entrada, numDoc: entrada.numDoc.trim(), nombreCompleto: entrada.nombreCompleto.trim(),
    email: entrada.email.trim().toLowerCase(), telefono: entrada.telefono.trim().replace(/[ ()-]/g, ""),
    direccion: entrada.direccion.trim(), descripcionHechos: entrada.descripcionHechos.trim(),
    pedidoConcreto: entrada.pedidoConcreto.trim(),
  };
  if (!datos.nombreCompleto || datos.nombreCompleto.length > 200) return { error: "Ingresa un nombre de hasta 200 caracteres." };
  if (!(datos.tipoDoc === "DNI" ? /^\d{8}$/ : /^[a-z0-9-]{1,30}$/i).test(datos.numDoc)) return { error: "Revisa el número de documento." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email) || datos.email.length > 200) return { error: "Ingresa un correo electrónico válido." };
  if (datos.telefono && !/^\+?\d{7,15}$/.test(datos.telefono)) return { error: "Ingresa un teléfono válido o deja el campo vacío." };
  if (datos.direccion.length > 300) return { error: "La dirección admite hasta 300 caracteres." };
  if (datos.descripcionHechos.length < 15 || datos.descripcionHechos.length > 4000) return { error: "Describe lo ocurrido con entre 15 y 4000 caracteres." };
  if (datos.pedidoConcreto.length < 10 || datos.pedidoConcreto.length > 2000) return { error: "Describe tu pedido con entre 10 y 2000 caracteres." };
  const monto = datos.montoReclamado.trim().replace(",", ".");
  if (monto && !/^\d{1,8}(?:\.\d{1,2})?$/.test(monto)) return { error: "Ingresa un monto no negativo con hasta dos decimales." };
  return { datos: { ...datos, montoReclamado: monto ? Number(monto) : null } };
}

export function leerConstancia(valor: unknown) {
  if (!valor || typeof valor !== "object" || !("ok" in valor) || valor.ok !== true ||
      !("codigo" in valor) || typeof valor.codigo !== "string" || !valor.codigo.trim()) return null;
  const id = "id" in valor && typeof valor.id === "string" && valor.id.trim() ? valor.id : null;
  const fecha = "fecha" in valor && typeof valor.fecha === "string" && Number.isFinite(Date.parse(valor.fecha)) ? valor.fecha : null;
  return { codigo: valor.codigo, id, fecha };
}
