import { useIsFocused } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/shared/api/supabase";
import { useSeguimientoViaje } from "../context/ViajeContext";
import { useViajeStore } from "../store/viajeStore";
import {
  leerEstadoConductor, opcionesConsultaConductor, type AsignacionConductor, type AsignacionRegistrada, type ConductorViaje,
} from "../utils/consultaConductorViaje";
import { coordenadasValidas } from "../services/geocodingService";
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

const LIMITE_SIN_CAMBIOS_MS = 30000;
type Lectura = ConductorViaje & { cambioPosicionEn: number };

function registrarLectura(conductor: ConductorViaje, anterior: Lectura | null | undefined): Lectura {
  const sinCambio = anterior?.lat === conductor.lat && anterior.lng === conductor.lng;
  return { ...conductor, cambioPosicionEn: sinCambio ? anterior.cambioPosicionEn : Date.now() };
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
  const queryClient = useQueryClient();
  const opciones = opcionesConsultaConductor(asignacion, leerConductor, leerAsignacion, conciliar);
  const consulta = useQuery({
    ...opciones,
    queryFn: async (contexto): Promise<Lectura | null> => {
      const conductor = await opciones.queryFn(contexto);
      if (!conductor) return null;
      const anterior = queryClient.getQueryData<Lectura | null>(opciones.queryKey);
      return registrarLectura(conductor, anterior);
    },
    enabled: consultar,
    refetchInterval: consultar ? refrescarCadaMs ?? false : false,
    refetchOnReconnect: "always",
  });
  const lectura = asignacion ? consulta.data : null;
  const punto = lectura?.lat != null && lectura.lng != null
    ? { latitude: lectura.lat, longitude: lectura.lng }
    : null;
  const posicion = punto && coordenadasValidas(punto) ? punto : null;
  const caducaEn = lectura?.cambioPosicionEn ? lectura.cambioPosicionEn + LIMITE_SIN_CAMBIOS_MS : null;
  const [vencida, setVencida] = useState<number | null>(null);
  useEffect(() => {
    if (!caducaEn) return;
    const reloj = setTimeout(() => setVencida(caducaEn), Math.max(0, caducaEn - Date.now()));
    return () => clearTimeout(reloj);
  }, [caducaEn]);

  return {
    ...(porVerificar
      ? { estado: errorViaje ? "error" as const : "cargando" as const, conductor: null }
      : leerEstadoConductor(asignacion, consulta)),
    asignacion: asignacion ? JSON.stringify(asignacion) : null,
    posicion,
    posicionDesactualizada: Boolean(posicion && (consulta.isError || vencida === caducaEn)),
    reintentar: () => {
      if (porVerificar) void useViajeStore.getState().recuperarViajeActivo();
      else if (consultar) void consulta.refetch({ cancelRefetch: false });
    },
  };
}

export type ConsultaConductorViaje = ReturnType<typeof useConductorViaje>;
