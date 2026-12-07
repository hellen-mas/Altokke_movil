import { supabase } from "@/shared/api/supabase";
import { useEffect, useState } from "react";
import { useViajeStore } from "../store/viajeStore";
import type { ViajePasajero } from "../utils/viajePasajero";

let secuenciaCanalesViaje = 0;

export function useViajeEnVivo(viajeId: string | null, versionCuenta: number) {
  const [conexion, setConexion] = useState<{ viajeId: string; versionCuenta: number; conectado: boolean }>();

  useEffect(() => {
    if (!viajeId) return;
    let activo = true;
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
        const conectado = estado === "SUBSCRIBED";
        setConexion({ viajeId, versionCuenta, conectado });
        if (conectado) {
          // Conciliar cambios entre el snapshot inicial y el alta del canal, o durante una interrupción.
          actual.conciliarViajeActivo(viajeId, versionCuenta);
        }
      });

    return () => {
      activo = false;
      void supabase.removeChannel(canal);
    };
  }, [viajeId, versionCuenta]);

  return conexion?.viajeId === viajeId && conexion.versionCuenta === versionCuenta && conexion.conectado;
}
