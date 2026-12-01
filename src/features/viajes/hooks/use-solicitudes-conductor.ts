import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { supabase } from "@/shared/api/supabase";
import { conductorService } from "@/features/conductores/services/conductorService";

export interface SolicitudViajeItem {
  id: string;
  pasajeroId: string;
  origenTexto: string;
  destinoTexto: string;
  tarifaEstimada: number;
  distanciaKm: number | null;
  metodoPago: string | null;
  tipoServicio: "normal" | "express" | null;
  pagaCon: number | null;
  vueltoEstimado: number | null;
  creadoEn: string;
}

export function useSolicitudesConductor() {
  const [solicitudes, setSolicitudes] = useState<SolicitudViajeItem[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [aceptandoId, setAceptandoId] = useState<string | null>(null);
  const aceptando = useRef(false);
  const omitidas = useRef(new Set<string>());
  const secuencia = useRef({ carga: 0 });

  const cargarSolicitudes = useCallback(async () => {
    const turno = ++secuencia.current.carga;
    try {
      const datos = await conductorService.obtenerSolicitudesPendientes();
      if (turno !== secuencia.current.carga) return;

      setErrorCarga(null);
      setSolicitudes(datos.filter((v) => !omitidas.current.has(v.id)).map((v) => ({
        id: v.id,
        pasajeroId: v.pasajero_id,
        origenTexto: v.origen_texto,
        destinoTexto: v.destino_texto,
        tarifaEstimada: Number(v.tarifa_estimada),
        distanciaKm: v.distancia_km == null ? null : Number(v.distancia_km),
        metodoPago: v.metodo_pago,
        tipoServicio: v.tipo_servicio,
        pagaCon: v.paga_con == null ? null : Number(v.paga_con),
        vueltoEstimado: v.vuelto_estimado == null ? null : Number(v.vuelto_estimado),
        creadoEn: v.creado_en,
      })));
    } catch (err) {
      if (turno !== secuencia.current.carga) return;
      setErrorCarga(err instanceof Error ? err.message : "Error al cargar solicitudes");
    } finally {
      if (turno === secuencia.current.carga) setCargando(false);
    }
  }, []);

  useEffect(() => {
    let activo = true;
    const consultas = secuencia.current;

    const refrescar = () => {
      if (activo) void cargarSolicitudes();
    };
    const inicial = setTimeout(refrescar, 0);
    const canal = supabase
      .channel("solicitudes_conductor")
      .on("postgres_changes", { event: "*", schema: "public", table: "viajes" }, refrescar)
      .subscribe((estado) => {
        if (estado === "SUBSCRIBED") refrescar();
      });

    // RLS puede impedir que llegue el cambio de una solicitud asignada a otro conductor.
    const intervalo = setInterval(() => {
      if (AppState.currentState === "active") refrescar();
    }, 15000);
    const app = AppState.addEventListener("change", (estado) => {
      if (estado === "active") refrescar();
    });

    return () => {
      activo = false;
      consultas.carga++;
      clearTimeout(inicial);
      clearInterval(intervalo);
      app.remove();
      void supabase.removeChannel(canal);
    };
  }, [cargarSolicitudes]);

  const rechazarSolicitud = useCallback((viajeId: string) => {
    omitidas.current.add(viajeId);
    setSolicitudes((prev) => prev.filter((s) => s.id !== viajeId));
  }, []);

  const aceptarSolicitud = useCallback(async (viajeId: string): Promise<boolean> => {
    if (aceptando.current) return false;
    aceptando.current = true;
    setAceptandoId(viajeId);
    setErrorAccion(null);
    try {
      await conductorService.aceptarSolicitud(viajeId);
      rechazarSolicitud(viajeId);
      return true;
    } catch (err) {
      const mensaje = (err as { message?: string } | null)?.message;
      if (mensaje?.includes("Solicitud no disponible")) {
        setSolicitudes((prev) => prev.filter((s) => s.id !== viajeId));
        setErrorAccion("Esta carrera ya fue tomada o cancelada.");
      } else {
        setErrorAccion(mensaje || "No se pudo aceptar la solicitud.");
      }
      void cargarSolicitudes();
      return false;
    } finally {
      aceptando.current = false;
      setAceptandoId(null);
    }
  }, [cargarSolicitudes, rechazarSolicitud]);

  return {
    solicitudes,
    cargando,
    error: errorAccion ?? errorCarga,
    aceptandoId,
    recargar: async () => {
      setErrorAccion(null);
      await cargarSolicitudes();
    },
    aceptarSolicitud,
    rechazarSolicitud,
  };
}
