import { useIsFocused } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/shared/api/supabase";
import { useSeguimientoViaje } from "../context/ViajeContext";
import { useViajeStore } from "../store/viajeStore";
import {
  leerEstadoConductor, opcionesConsultaConductor, type AsignacionConductor, type AsignacionRegistrada,
} from "../utils/consultaConductorViaje";
import type { ViajePasajero } from "../utils/viajePasajero";

export type { ConductorViaje } from "../utils/consultaConductorViaje";

async function leerConductor(viajeId: string, signal: AbortSignal) {
  const { data, error } = await supabase
    .rpc("obtener_conductor_viaje", { p_viaje_id: viajeId })
    .abortSignal(signal);
  if (error) throw error;
  return data?.[0] ?? null;
}

async function leerAsignacion(viajeId: string, signal: AbortSignal) {
  const { data, error } = await supabase
    .from("viajes")
    .select("conductor_id, aceptado_en")
    .eq("id", viajeId)
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function conciliar(asignacion: AsignacionConductor, observada: AsignacionRegistrada | null) {
  const actual = useViajeStore.getState();
  // Una ficha vieja no puede invalidar una asignación más nueva del mismo viaje.
  if (actual.viajeActivo?.conductor_id !== asignacion.conductorId ||
      actual.viajeActivo.aceptado_en !== asignacion.aceptadoEn) return;
  actual.conciliarViajeActivo(asignacion.viajeId, asignacion.versionCuenta, observada);
}

export function useConductorViaje(viaje: ViajePasajero | null, refrescarCadaMs?: number) {
  const visible = useIsFocused();
  const { appActiva } = useSeguimientoViaje();
  const versionCuenta = useViajeStore((s) => s.versionCuenta);
  const porVerificar = useViajeStore((s) => s.asignacionPorVerificar);
  const errorViaje = useViajeStore((s) => s.recuperacion === "error");
  const asignacion = !porVerificar && viaje?.conductor_id && viaje.estado && viaje.estado !== "buscando" ? {
    versionCuenta,
    viajeId: viaje.id,
    conductorId: viaje.conductor_id,
    aceptadoEn: viaje.aceptado_en,
  } : null;

  const consultar = Boolean(asignacion && visible && appActiva);
  const consulta = useQuery({
    ...opcionesConsultaConductor(asignacion, leerConductor, leerAsignacion, conciliar),
    enabled: consultar,
    refetchInterval: consultar ? refrescarCadaMs ?? false : false,
  });

  return {
    ...(porVerificar
      ? { estado: errorViaje ? "error" as const : "cargando" as const, conductor: null }
      : leerEstadoConductor(asignacion, consulta)),
    asignacion: asignacion ? JSON.stringify(asignacion) : null,
    reintentar: () => {
      if (porVerificar) void useViajeStore.getState().recuperarViajeActivo();
      else if (consultar) void consulta.refetch({ cancelRefetch: false });
    },
  };
}

export type ConsultaConductorViaje = ReturnType<typeof useConductorViaje>;
