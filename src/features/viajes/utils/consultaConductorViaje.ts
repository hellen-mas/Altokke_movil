import type { Database } from "@/shared/types/database.types";
import type { InfoConductor } from "../components/TarjetaConductor";

type FilaRPC = Database["public"]["Functions"]["obtener_conductor_viaje"]["Returns"][number];
export type FilaConductorViaje = Omit<FilaRPC, "telefono"> & { telefono: string | null };
export type ConductorViaje = InfoConductor & {
  telefono: string | null;
  lat: number | null;
  lng: number | null;
};

export type AsignacionConductor = {
  versionCuenta: number;
  viajeId: string;
  conductorId: string;
  aceptadoEn: string | null;
};

export type AsignacionRegistrada = { conductor_id: string | null; aceptado_en: string | null };

export function opcionesConsultaConductor(
  asignacion: AsignacionConductor | null,
  leer: (viajeId: string, signal: AbortSignal) => Promise<FilaConductorViaje | null>,
  leerAsignacion: (viajeId: string, signal: AbortSignal) => Promise<AsignacionRegistrada | null>,
  conciliar: (asignacion: AsignacionConductor, observada: AsignacionRegistrada | null) => void,
) {
  return {
    queryKey: ["conductor-viaje", asignacion] as const,
    queryFn: async ({ signal }: { signal: AbortSignal }): Promise<ConductorViaje | null> => {
      if (!asignacion) return null;
      const fila = await leer(asignacion.viajeId, signal);
      if (signal.aborted) return null;
      // El RPC devuelve la ficha por viaje y no incluye el ID del conductor.
      const vigente = await leerAsignacion(asignacion.viajeId, signal);
      if (signal.aborted) return null;
      if (vigente?.conductor_id !== asignacion.conductorId || vigente.aceptado_en !== asignacion.aceptadoEn) {
        conciliar(asignacion, vigente);
        return null;
      }
      if (!fila) return null;

      return {
        nombre: [fila.nombre, fila.apellidos].filter(Boolean).join(" "),
        calificacion: fila.calificacion ?? undefined,
        viajes: fila.viajes_completados ?? undefined,
        vehiculo: [fila.marca, fila.modelo].filter(Boolean).join(" ") || undefined,
        placa: fila.placa ?? undefined,
        color: fila.color ?? undefined,
        foto: fila.foto_url,
        telefono: fila.telefono,
        lat: fila.lat_actual,
        lng: fila.lng_actual,
      };
    },
    retry: false as const,
    staleTime: 0,
  };
}

export function leerEstadoConductor(
  asignacion: AsignacionConductor | null,
  consulta: { status: "pending" | "error" | "success"; data: ConductorViaje | null | undefined },
) {
  if (!asignacion) return { estado: "ausente", conductor: null } as const;
  if (consulta.status === "error") return { estado: "error", conductor: null } as const;
  if (consulta.status === "pending") return { estado: "cargando", conductor: null } as const;
  if (!consulta.data) return { estado: "ausente", conductor: null } as const;
  return { estado: "disponible", conductor: consulta.data } as const;
}
