import { supabase } from "@/shared/api/supabase";
import { useEffect, useState } from "react";
import { useViajeStore } from "../store/viajeStore";
import type { ViajePasajero } from "../utils/viajePasajero";
import { recuperarConexionAcotada } from "../utils/operacionesViajePasajero";

let secuenciaCanalesViaje = 0;

export type EstadoConexionViaje = "conectando" | "conectado" | "interrumpido";

export function useViajeEnVivo(viajeId: string | null, versionCuenta: number, visible: boolean) {
  const [conexion, setConexion] = useState<{ viajeId: string; versionCuenta: number; estado: EstadoConexionViaje }>();

  useEffect(() => {
    if (!viajeId) return;
    let activo = true;
    let ultimoEstado: EstadoConexionViaje | undefined;
    const canal = supabase
      .channel(`viaje_en_vivo_${viajeId}_${++secuenciaCanalesViaje}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "viajes", filter: `id=eq.${viajeId}` },
        (payload) => {
          if (!activo) return;
          const { conductor_id, aceptado_en } = payload.new as ViajePasajero;
          useViajeStore.getState().conciliarViajeActivo(viajeId, versionCuenta, { conductor_id, aceptado_en });
        },
      )
      .subscribe((estado) => {
        const actual = useViajeStore.getState();
        if (!activo || actual.versionCuenta !== versionCuenta || actual.viajeActivo?.id !== viajeId) return;
        const estadoConexion = estado === "SUBSCRIBED" ? "conectado" : "interrumpido";
        if (ultimoEstado === estadoConexion) return;
        ultimoEstado = estadoConexion;
        setConexion({ viajeId, versionCuenta, estado: estadoConexion });
        if (estadoConexion === "conectado") {
          // Recupera cambios entre la primera lectura y el alta o la reconexión.
          void actual.conciliarViajeActivo(viajeId, versionCuenta);
        }
      });

    return () => {
      activo = false;
      void supabase.removeChannel(canal);
    };
  }, [viajeId, versionCuenta]);

  const estado = conexion?.viajeId === viajeId && conexion.versionCuenta === versionCuenta
    ? conexion.estado : "conectando";

  useEffect(() => {
    if (!viajeId || !visible || estado !== "interrumpido") return;
    return recuperarConexionAcotada(async () => {
      await useViajeStore.getState().conciliarViajeActivo(viajeId, versionCuenta);
    });
  }, [viajeId, versionCuenta, visible, estado]);

  return estado;
}
