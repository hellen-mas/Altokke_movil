import { supabase } from "@/shared/api/supabase";
import {
  registroConductorService,
  DatosVehiculo,
  DocumentoAdjunto,
  DatosRegistroConductor,
} from "./registroConductorService";
import { consultarEstadoConductor } from "./estadoSolicitudService";
import { construirPerfil, type PerfilConductor } from "../utils/perfilConductor";

export type { PerfilConductor } from "../utils/perfilConductor";

export {
  type DatosVehiculo,
  type DocumentoAdjunto,
  type DatosRegistroConductor,
} from "./registroConductorService";

export class ConductorServiceError extends Error {
  constructor(message: string, public readonly originalError?: unknown) {
    super(message);
    this.name = "ConductorServiceError";
  }
}

export type EstadoConductor = "pendiente" | "aprobado" | "rechazado" | "suspendido";

export async function obtenerEstadoConductor(usuarioId: string): Promise<EstadoConductor> {
  const estado = await consultarEstadoConductor(usuarioId);
  if (!estado) throw new Error("No se encontró la solicitud del conductor.");
  return estado;
}

export const conductorService = {
  async obtenerHistorialConductor(conductorId: string) {
    if (!conductorId) throw new Error("Se requiere el ID del conductor.");

    const { data, error } = await supabase
      .from("viajes")
      .select("id, creado_en, origen_texto, destino_texto, tarifa_final, tarifa_estimada, estado")
      .eq("conductor_id", conductorId)
      .order("creado_en", { ascending: false })
      .limit(50);

    if (error) throw new Error(`No se pudo consultar el historial: ${error.message}`);

    return (data ?? []).map((viaje) => {
      const fecha = new Date(viaje.creado_en);
      return {
        id: viaje.id,
        fecha: fecha.toLocaleDateString("es-PE", { day: "2-digit", month: "short" }),
        hora: fecha.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" }),
        origen: viaje.origen_texto,
        destino: viaje.destino_texto,
        monto: Number(viaje.tarifa_final ?? viaje.tarifa_estimada ?? 0),
        estado: viaje.estado === "finalizado" ? ("Completado" as const) : ("Cancelado" as const),
      };
    });
  },

  asegurarSesionConductor: (correo: string, contrasena: string, datos: { nombre: string; apellidos: string; telefono: string; dni: string }) =>
    registroConductorService.asegurarSesionConductor(correo, contrasena, datos),
  subirArchivosConductor: (usuarioId: string, archivos: { foto?: string | null; dniFrente?: string | null; dniReverso?: string | null; selfie?: string | null; licenciaConducir?: DocumentoAdjunto | null; soat?: DocumentoAdjunto | null; antecedentesPenales?: DocumentoAdjunto | null; }) =>
    registroConductorService.subirArchivosConductor(usuarioId, archivos),
  registrarVehiculo: (usuarioId: string, vehiculo: DatosVehiculo) => registroConductorService.registrarVehiculo(usuarioId, vehiculo),
  completarRegistroConductor: (datos: DatosRegistroConductor) => registroConductorService.completarRegistroConductor(datos),

  async obtenerPerfilConductor(usuarioId: string): Promise<PerfilConductor> {
    const [usuario, perfil, vehiculo, documentos] = await Promise.all([
      supabase
        .from("usuarios")
        .select("id, nombre, apellidos, telefono, dni, fecha_nacimiento, avatar_url, foto_url")
        .eq("id", usuarioId)
        .maybeSingle(),
      supabase
        .from("conductores_perfil")
        .select("estado, en_linea, saldo_billetera, calificacion_promedio, viajes_completados")
        .eq("usuario_id", usuarioId)
        .maybeSingle(),
      supabase
        .from("vehiculos")
        .select("placa, marca, modelo, anio, color, capacidad")
        .eq("conductor_id", usuarioId)
        .order("creado_en", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("documentos")
        .select("tipo, estado")
        .eq("usuario_id", usuarioId),
    ]);
    return construirPerfil({ usuario, perfil, vehiculo, documentos });
  },

  async actualizarPerfilConductor(
    usuarioId: string,
    datos: { nombre?: string; apellidos?: string; telefono?: string; fotoUrl?: string | null; enLinea?: boolean }
  ): Promise<void> {
    const camposUsuario: { nombre?: string; apellidos?: string; telefono?: string; foto_url?: string | null; avatar_url?: string | null } = {};
    if (datos.nombre !== undefined) camposUsuario.nombre = datos.nombre.trim();
    if (datos.apellidos !== undefined) camposUsuario.apellidos = datos.apellidos.trim();
    if (datos.telefono !== undefined) camposUsuario.telefono = datos.telefono.trim();
    if (datos.fotoUrl !== undefined) {
      camposUsuario.foto_url = datos.fotoUrl;
      camposUsuario.avatar_url = datos.fotoUrl;
    }

    if (Object.keys(camposUsuario).length > 0) {
      const { error } = await supabase.from("usuarios").update(camposUsuario).eq("id", usuarioId);
      if (error) throw error;
    }

    if (datos.enLinea !== undefined) {
      const { error } = await supabase.from("conductores_perfil").update({ en_linea: datos.enLinea }).eq("usuario_id", usuarioId);
      if (error) throw error;
    }
  },

  async obtenerResumenGanancias(conductorId: string) {
    const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;
    const nombresDia = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

    try {
      const { data: viajes, error } = await supabase
        .from("viajes")
        .select("tarifa_final, tarifa_estimada, finalizado_en, creado_en")
        .eq("conductor_id", conductorId)
        .eq("estado", "finalizado")
        .order("creado_en", { ascending: false });

      if (error) throw error;

      const hoyStr = new Date().toDateString();
      let totalSemana = 0;
      let totalHoy = 0;
      let viajesHoy = 0;
      const mapaDias: Record<string, number> = Object.fromEntries(DIAS.map((d) => [d, 0]));

      for (const v of viajes || []) {
        const monto = Number(v.tarifa_final ?? v.tarifa_estimada ?? 0);
        totalSemana += monto;
        const f = new Date(v.finalizado_en || v.creado_en);
        if (f.toDateString() === hoyStr) {
          totalHoy += monto;
          viajesHoy += 1;
        }
        const diaSemana = nombresDia[f.getDay()];
        if (diaSemana in mapaDias) mapaDias[diaSemana] += monto;
      }

      return {
        totalSemana, variacionSemana: totalSemana > 0 ? 10 : 0, totalHoy,
        viajesCompletadosHoy: viajesHoy, promedioPorViaje: viajesHoy > 0 ? totalHoy / viajesHoy : 0,
        saldoDisponible: totalSemana, porDia: DIAS.map((dia) => ({ dia, monto: mapaDias[dia] || 0 })),
      };
    } catch (err: unknown) {
      console.warn("Aviso al calcular resumen de ganancias:", err);
      return {
        totalSemana: 0, variacionSemana: 0, totalHoy: 0, viajesCompletadosHoy: 0,
        promedioPorViaje: 0, saldoDisponible: 0, porDia: DIAS.map((dia) => ({ dia, monto: 0 })),
      };
    }
  },

  async obtenerSolicitudesPendientes() {
    const { data, error } = await supabase
      .from("viajes")
      .select("id, pasajero_id, origen_texto, destino_texto, origen_lat, origen_lng, distancia_km, tarifa_estimada, metodo_pago, tipo_servicio, paga_con, vuelto_estimado, creado_en")
      .eq("estado", "buscando")
      .is("conductor_id", null)
      .order("creado_en", { ascending: false })
      .limit(10);
    if (error) throw new ConductorServiceError(`No se pudieron cargar las solicitudes: ${error.message}`, error);
    return data || [];
  },

  async aceptarSolicitud(viajeId: string, _conductorId?: string): Promise<void> {
    const { error } = await supabase.rpc("aceptar_viaje", { p_viaje_id: viajeId });
    if (error) throw error;
  },

  async cambiarEstadoViaje(
    viajeId: string,
    nuevoEstado: "en_camino_origen" | "esperando_pasajero" | "en_viaje"
  ): Promise<{ ok: boolean; viaje_id: string; estado_anterior: string; estado_nuevo: string }> {
    const { data, error } = await supabase.rpc("cambiar_estado_viaje", { p_viaje_id: viajeId, p_nuevo_estado: nuevoEstado });
    if (error) throw error;

    return data;
  },

  async cancelarViajeConductor(viajeId: string, motivo: string): Promise<{ ok: boolean; viaje_id: string; reabierto: boolean; motivo: string }> {
    const { data, error } = await supabase.rpc("cancelar_viaje_conductor", { p_viaje_id: viajeId, p_motivo: motivo });
    if (error) throw error;
    return data;
  },

  async obtenerViajeActivoConductor(conductorId: string) {
    if (!conductorId) {
      throw new Error("Se requiere el ID del conductor");
    };

    const estadosActivos = [
      "aceptado", 
      "en_camino_origen", 
      "esperando_pasajero", 
      "en_viaje"
    ] as const;

    const { data, error } = await supabase
      .from("viajes")
      .select("*")
      .eq("conductor_id", conductorId)
      .in("estado", estadosActivos)
      .order("creado_en", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(
        `No se pudo verificar el viaje activo: ${error.message}`
      );
    }
    
    return data;
  },

  /** Cómo quedó realmente un viaje; se usa cuando una acción falla y no se sabe si se aplicó. */
  async obtenerViaje(viajeId: string) {
    const { data, error } = await supabase.from("viajes").select("*").eq("id", viajeId).maybeSingle();
    if (error) throw error;
    return data;
  },

  async obtenerCobroPendiente(conductorId: string) {
    const { data, error } = await supabase
      .from("viajes")
      .select("*")
      .eq("conductor_id", conductorId)
      .eq("estado", "finalizado")
      .eq("pago_estado", "pendiente")
      .order("creado_en", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data;
  },

  async finalizarViaje(viajeId: string, _tarifaFinal?: number, _conductorId?: string): Promise<void> {
    const { error } = await supabase.rpc("finalizar_viaje", { p_viaje_id: viajeId });
    if (error) throw error;
  },

  async actualizarUbicacion(conductorId: string, lat: number, lng: number): Promise<void> {
    if (!conductorId) return;
    const { error } = await supabase
      .from("conductores_perfil")
      .update({ lat_actual: lat, lng_actual: lng })
      .eq("usuario_id", conductorId);
    if (error) throw new ConductorServiceError(`Fallo al actualizar GPS: ${error.message}`, error);
  },

  async obtenerPasajeroViaje(viajeId: string) {
    if (!viajeId) return null;
    const { data, error } = await supabase.rpc("obtener_datos_viaje_conductor", { p_viaje_id: viajeId });
    if (!error && data) {
      const r = data as { pasajero_primer_nombre?: string; pasajero_avatar?: string | null };
      return {
        nombreCompleto: r.pasajero_primer_nombre || "Pasajero",
        fotoUrl: r.pasajero_avatar || null,
      };
    }
    const { data: legacy, error: errLeg } = await supabase.rpc("obtener_pasajero_viaje", { p_viaje_id: viajeId });
    if (!errLeg && legacy?.length) {
      const p = legacy[0];
      return {
        nombreCompleto: `${p.nombre} ${p.apellidos}`.trim(),
        fotoUrl: p.foto_url as string | null,
      };
    }
    if (error) throw error;
    return null;
  },
};
