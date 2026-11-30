import { supabase } from "@/shared/api/supabase";
import { Tables } from "@/shared/types/database.types";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

let secuenciaCanalesViaje = 0;

export type ViajeEnVivo = Tables<"viajes">;

export function useViajeEnVivo(viajeId: string | null) {
  const [viaje, setViaje] = useState<ViajeEnVivo | null>(null);
  const [fallo, setFallo] = useState<{ viajeId: string; mensaje: string } | null>(null);
  const [conectado, setConectado] = useState(true);
  const cargaActual = useRef<(() => Promise<void>) | null>(null);
  const recargar = useCallback(() => { void cargaActual.current?.(); }, []);

  useEffect(() => {
    if (!viajeId) return;
    let activo = true;
    let revision = 0;

    // Carga: el viaje tal cual está ahora
    const cargar = async () => {
      const turno = ++revision;
      try {
        const { data, error: errorCarga } = await supabase
          .from("viajes")
          .select("*")
          .eq("id", viajeId)
          .maybeSingle();

        if (!activo || turno !== revision) return;
        if (errorCarga) {
          setFallo({ viajeId, mensaje: errorCarga.message });
          return;
        }
        setFallo(data ? null : { viajeId, mensaje: "El viaje ya no está disponible." });
        setViaje(data);
      } catch (err: unknown) {
        if (!activo || turno !== revision) return;
        console.warn("Aviso al consultar viaje en vivo:", err);
        setFallo({ viajeId, mensaje: err instanceof Error ? err.message : "Error de conectividad" });
      }
    };

    cargaActual.current = cargar;
    void cargar();

    // Identificador único para cada instancia de suscripción
    const identificadorCanal =
      `${Date.now()}_${++secuenciaCanalesViaje}`;

    // Suscripción: cada cambio del viaje llega a esta parte
    const canal = supabase
      .channel(`viaje_en_vivo_${viajeId}_${identificadorCanal}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "viajes",
          filter: `id=eq.${viajeId}`,
        },
        (payload) => {
          if (!activo) return;
          revision++;
          setFallo(null);
          setViaje(payload.new as ViajeEnVivo);
        }
      )
      .subscribe((estado) => {
        if (!activo) return;
        if (estado === "SUBSCRIBED") {
          setConectado(true);
          // Al reconectar se recarga, por si hubo cambios mientras no había señal
          cargar();
        } else {
          setConectado(false);
        }
      });
    const app = AppState.addEventListener("change", (estado) => {
      if (estado === "active") void cargar();
    });

    // Limpieza: al salir de la pantalla se cierra la suscripción
    return () => {
      activo = false;
      cargaActual.current = null;
      app.remove();
      void supabase.removeChannel(canal);
    };
  }, [viajeId]);

  const viajeActual = viajeId && viaje?.id === viajeId ? viaje : null;
  const error = viajeId && fallo?.viajeId === viajeId ? fallo.mensaje : null;
  const cargando = Boolean(viajeId) && viajeActual === null && error === null;

  return { viaje: viajeActual, cargando, error, conectado, recargar };
}
