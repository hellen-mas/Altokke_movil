export const MAX_COMENTARIO_CALIFICACION = 500;

export type ContextoCalificacion = {
  viajeId: string;
  autorId: string;
  receptorId: string;
};

export type BorradorCalificacion = {
  puntuacion: number;
  comentario: string;
  etiquetas: string[];
};

export type CalificacionGuardada = { id: string; puntuacion: number };

export type ResultadoCalificacion =
  | { tipo: "registrada"; calificacion: CalificacionGuardada }
  | { tipo: "rechazada" | "incierta" | "conflicto" };

export type EstadoCalificacion =
  | { tipo: "verificando" | "lista" | "sinRegistro" | "enviando" | "rechazada" | "incierta" | "noDisponible" | "saliendo" }
  | { tipo: "registrada" | "existente"; calificacion: CalificacionGuardada };

function puntuacionValida(puntuacion: number) {
  return Number.isInteger(puntuacion) && puntuacion >= 1 && puntuacion <= 5;
}

export function leerCalificacion(fila: unknown, contexto: ContextoCalificacion): CalificacionGuardada | null {
  if (!fila || typeof fila !== "object" || Array.isArray(fila)) return null;
  const { id, viaje_id, autor_id, receptor_id, puntuacion } = fila as Record<string, unknown>;
  if (typeof id !== "string" || !id.trim() || viaje_id !== contexto.viajeId ||
      autor_id !== contexto.autorId || receptor_id !== contexto.receptorId ||
      typeof puntuacion !== "number" || !puntuacionValida(puntuacion)) return null;
  return { id, puntuacion };
}

export function calificando(estado: EstadoCalificacion) {
  return estado.tipo === "enviando" || estado.tipo === "verificando";
}

function puedeEnviar(estado: EstadoCalificacion) {
  return estado.tipo === "lista" || estado.tipo === "sinRegistro" || estado.tipo === "rechazada";
}

type OperacionesCalificacion = {
  obtenerCalificacion: (contexto: ContextoCalificacion) => Promise<CalificacionGuardada | null>;
  registrarCalificacion: (contexto: ContextoCalificacion, borrador: BorradorCalificacion) => Promise<ResultadoCalificacion>;
};

export function crearControlCalificacion(
  contexto: ContextoCalificacion | null,
  operaciones: OperacionesCalificacion,
  viajeVigente: () => boolean,
) {
  let vista: { estado: EstadoCalificacion; borrador: BorradorCalificacion } = {
    estado: { tipo: contexto ? "verificando" : "noDisponible" },
    borrador: { puntuacion: 0, comentario: "", etiquetas: [] },
  };
  const oyentes = new Set<() => void>();
  let activa = false;
  let version = 0;
  const vigente = (turno = version) => activa && turno === version && viajeVigente();

  function publicar(cambios: Partial<typeof vista>) {
    vista = { ...vista, ...cambios };
    oyentes.forEach((avisar) => avisar());
  }

  function cambiar(nuevo: EstadoCalificacion) {
    publicar({ estado: nuevo });
  }

  async function comprobar(reintento = false) {
    if (!contexto || !vigente()) return;
    const turno = version;
    cambiar({ tipo: "verificando" });
    try {
      const calificacion = await operaciones.obtenerCalificacion(contexto);
      if (vigente(turno)) cambiar(calificacion ? { tipo: "existente", calificacion } : { tipo: reintento ? "sinRegistro" : "lista" });
    } catch {
      if (vigente(turno)) cambiar({ tipo: "incierta" });
    }
  }

  return {
    obtenerVista: () => vista,
    suscribir(avisar: () => void) {
      oyentes.add(avisar);
      return () => { oyentes.delete(avisar); };
    },
    iniciar() {
      activa = true;
      if (contexto) void comprobar();
    },
    detener() {
      activa = false;
      version++;
    },
    async verificar() {
      if (vista.estado.tipo === "incierta") await comprobar(true);
    },
    editar(actualizar: (anterior: BorradorCalificacion) => BorradorCalificacion) {
      const { estado, borrador } = vista;
      if (!contexto || !vigente() || (!puedeEnviar(estado) && estado.tipo !== "incierta")) return;
      publicar({ borrador: actualizar(borrador) });
    },
    async enviar() {
      const { estado, borrador } = vista;
      if (!contexto || !vigente() || !puedeEnviar(estado) ||
          !puntuacionValida(borrador.puntuacion) || borrador.comentario.length > MAX_COMENTARIO_CALIFICACION) return;
      const turno = version;
      cambiar({ tipo: "enviando" });
      let resultado: ResultadoCalificacion;
      try {
        resultado = await operaciones.registrarCalificacion(contexto, borrador);
      } catch {
        resultado = { tipo: "incierta" };
      }
      if (!vigente(turno)) return;
      if (resultado.tipo === "incierta" || resultado.tipo === "conflicto") {
        // La escritura pudo completarse aunque se perdiera su respuesta.
        await comprobar(true);
      } else if (resultado.tipo === "registrada") {
        cambiar(resultado);
      } else {
        cambiar({ tipo: "rechazada" });
      }
    },
    salir(cerrar: (puntuacion?: number) => void) {
      const { estado } = vista;
      if (!vigente() || calificando(estado) || estado.tipo === "saliendo") return;
      const puntuacion = estado.tipo === "registrada" || estado.tipo === "existente" ? estado.calificacion.puntuacion : undefined;
      cambiar({ tipo: "saliendo" });
      cerrar(puntuacion);
    },
  };
}
