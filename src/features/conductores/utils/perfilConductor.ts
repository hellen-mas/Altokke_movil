// Arma el perfil del conductor SOLO con datos leídos de la base de datos.
// Lo que no existe queda vacío (null o ""), nunca se rellena con ejemplos.

export interface VehiculoPerfil {
  placa: string;
  marca: string;
  modelo: string;
  color: string;
  anio: number | null;
  capacidad: number | null;
}

type TipoDocumentoPerfil = "dni" | "licencia" | "soat" | "antecedentesPenales";

export interface PerfilConductor {
  id: string;
  nombre: string;
  apellidos: string;
  nombreCompleto: string;
  correo: string;
  telefono: string;
  dni: string;
  fechaNacimiento: string;
  foto: string | null;
  calificacion: number | null;
  viajes: number | null;
  estado: string;
  enLinea: boolean;
  saldoBilletera: number | null;
  vehiculo: VehiculoPerfil | null;
  documentos: Partial<Record<TipoDocumentoPerfil, string>>;
  identidadVerificada: boolean;
}

type Lectura<T> = { data: T | null; error: unknown };

export interface LecturasPerfil {
  usuario: Lectura<{
    id: string;
    nombre: string | null;
    apellidos: string | null;
    telefono: string | null;
    dni: string | null;
    fecha_nacimiento: string | null;
    avatar_url: string | null;
    foto_url: string | null;
  }>;
  perfil: Lectura<{
    estado: string | null;
    en_linea: boolean | null;
    saldo_billetera: number | null;
    calificacion_promedio: number | null;
    viajes_completados: number | null;
  }>;
  vehiculo: Lectura<VehiculoPerfil>;
  documentos: Lectura<{ tipo: string | null; estado: string | null }[]>;
}

const ETIQUETAS_ESTADO: Record<string, string> = {
  aprobado: "Conductor activo",
  pendiente: "En verificación",
  rechazado: "Solicitud observada",
  suspendido: "Cuenta suspendida",
};

const numeroONulo = (valor: number | null) => (valor === null ? null : Number(valor));

export function construirPerfil(lecturas: LecturasPerfil): PerfilConductor {
  const { usuario, perfil, vehiculo, documentos } = lecturas;
  // Si falla una sola lectura no se arma un perfil a medias
  const fallo = usuario.error ?? perfil.error ?? vehiculo.error ?? documentos.error;
  if (fallo) throw fallo;

  const u = usuario.data;
  const p = perfil.data;
  if (!u || !p) throw new Error("No encontramos los datos de tu cuenta de conductor.");

  const docs: PerfilConductor["documentos"] = {};
  for (const doc of documentos.data ?? []) {
    const tipo = (doc.tipo ?? "").toUpperCase();
    const estado = (doc.estado ?? "pendiente").toUpperCase();
    if (tipo.includes("DNI")) docs.dni = estado;
    else if (tipo.includes("LICENCIA")) docs.licencia = estado;
    else if (tipo.includes("SOAT")) docs.soat = estado;
    else if (tipo.includes("ANTECEDENTES")) docs.antecedentesPenales = estado;
  }

  const apellidos = (u.apellidos ?? "").trim();
  const nombreCompleto = `${(u.nombre ?? "").trim()} ${apellidos}`.trim() || "Conductor";

  return {
    id: u.id,
    nombre: nombreCompleto,
    apellidos,
    nombreCompleto,
    correo: "", // lo completa el hook con el correo de la sesión
    telefono: u.telefono ?? "",
    dni: u.dni ?? "",
    // La fecha llega como AAAA-MM-DD; se voltea sin convertirla, para que no cambie de día
    fechaNacimiento: u.fecha_nacimiento?.split("-").reverse().join("/") ?? "",
    foto: u.avatar_url || u.foto_url || null,
    calificacion: numeroONulo(p.calificacion_promedio),
    viajes: numeroONulo(p.viajes_completados),
    estado: ETIQUETAS_ESTADO[p.estado ?? ""] ?? "Estado no registrado",
    enLinea: Boolean(p.en_linea),
    saldoBilletera: numeroONulo(p.saldo_billetera),
    vehiculo: vehiculo.data,
    documentos: docs,
    identidadVerificada: p.estado === "aprobado",
  };
}

/** Mientras no hay datos de la base: solo lo que trae la sesión; el resto queda vacío. */
export function perfilSinDatos(
  id: string,
  sesion: { nombreCompleto: string; apellidos: string; correo: string; telefono: string; fotoUrl: string | null }
): PerfilConductor {
  return {
    id,
    nombre: sesion.nombreCompleto,
    apellidos: sesion.apellidos,
    nombreCompleto: sesion.nombreCompleto,
    correo: sesion.correo,
    telefono: sesion.telefono,
    dni: "",
    fechaNacimiento: "",
    foto: sesion.fotoUrl,
    calificacion: null,
    viajes: null,
    estado: "",
    enLinea: false,
    saldoBilletera: null,
    vehiculo: null,
    documentos: {},
    identidadVerificada: false,
  };
}
