import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { conductorService } from "@/features/conductores/services/conductorService";
import {
  aplicarCambioViaje,
  quitarViaje,
  resolverEstadoViaje,
  type RecuperacionViaje,
  type ViajeConductor,
} from "@/features/conductores/utils/recuperacionViaje";
import { supabase } from "@/shared/api/supabase";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

// La clave incluye el userId: otra cuenta nunca ve el viaje de la anterior.
export const claveViajeConductor = (userId: string | null) =>
  ["viaje-conductor", userId] as const;

async function consultarViajeConductor(conductorId: string): Promise<RecuperacionViaje> {
  const [activo, cobroPendiente] = await Promise.all([
    conductorService.obtenerViajeActivoConductor(conductorId),
    conductorService.obtenerCobroPendiente(conductorId),
  ]);
  return { activo, cobroPendiente };
}

/** Única fuente del viaje activo y del cobro pendiente del conductor. */
export function useViajeConductor() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  const { data, isError, isFetching, isFetchedAfterMount, refetch } = useQuery({
    queryKey: claveViajeConductor(userId),
    queryFn: () => consultarViajeConductor(userId!),
    enabled: !!userId,
    staleTime: 0, // siempre se vuelve a consultar al entrar o volver a la app
    retry: 1,
    networkMode: "always", // sin internet debe fallar y avisar, no quedarse cargando
    refetchOnReconnect: "always",
  });

  const recargar = useCallback(async () => {
    if (userId) await refetch();
  }, [userId, refetch]);

  // Guarda un resultado confirmado. Antes cancela consultas en vuelo,
  // para que una respuesta atrasada no lo sobrescriba.
  const guardar = useCallback(
    async (cambiar: (datos: RecuperacionViaje) => RecuperacionViaje) => {
      const queryKey = claveViajeConductor(userId);
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<RecuperacionViaje>(queryKey, (datos) => datos && cambiar(datos));
    },
    [userId, queryClient]
  );

  const aplicar = useCallback(
    (viaje: ViajeConductor) => guardar((datos) => aplicarCambioViaje(datos, viaje)),
    [guardar]
  );
  const quitar = useCallback(
    (viajeId: string) => guardar((datos) => quitarViaje(datos, viajeId)),
    [guardar]
  );
  // Cambia la etapa sobre la versión vigente del viaje, no sobre la que había al tocar el botón
  const cambiarEtapa = useCallback(
    (viajeId: string, etapa: ViajeConductor["estado"]) =>
      guardar((datos) =>
        datos.activo?.id === viajeId
          ? aplicarCambioViaje(datos, { ...datos.activo, estado: etapa, actualizado_en: null })
          : datos
      ),
    [guardar]
  );

  return {
    estado: resolverEstadoViaje(data, isError),
    activo: data?.activo ?? null,
    cobroPendiente: data?.cobroPendiente ?? null,
    desactualizado: isError,
    consultando: isFetching,
    consultadoAlEntrar: isFetchedAfterMount,
    recargar,
    aplicar,
    quitar,
    cambiarEtapa,
  };
}

/**
 * Lleva a la pantalla del viaje: al abrir el módulo (carrera o cobro pendiente) y cada vez
 * que aparece una carrera nueva, por ejemplo cuando el pasajero acepta una contraoferta.
 * Navega una sola vez por viaje.
 */
export function useSeguirViajeAsignado(habilitado: boolean) {
  const { userId } = useAuth();
  const { estado, activo, consultadoAlEntrar, recargar } = useViajeConductor();
  const seguido = useRef<{ userId: string; viajeId: string | null } | null>(null);
  const activoId = activo?.id ?? null;

  // Solo escucha los viajes asignados a este conductor
  useEffect(() => {
    if (!habilitado || !userId) return;
    const canal = supabase
      .channel(`asignacion_conductor_${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "viajes", filter: `conductor_id=eq.${userId}` },
        () => void recargar()
      )
      .subscribe((estadoCanal) => {
        if (estadoCanal === "SUBSCRIBED") void recargar();
      });
    return () => {
      void supabase.removeChannel(canal);
    };
  }, [habilitado, userId, recargar]);

  useEffect(() => {
    if (!habilitado || !userId || !consultadoAlEntrar) return;
    // Si falló o sigue cargando, se espera a tener una respuesta válida
    if (estado === "cargando" || estado === "error") return;

    const primeraVez = seguido.current?.userId !== userId;
    const anterior = primeraVez ? null : seguido.current?.viajeId ?? null;
    seguido.current = { userId, viajeId: activoId ?? anterior };

    if (activoId && activoId !== anterior) {
      router.navigate({ pathname: "/conductor/viaje-activo", params: { panel: "viaje" } });
    } else if (primeraVez && estado === "cobro") {
      router.navigate({ pathname: "/conductor/viaje-activo", params: { panel: "cobro" } });
    }
  }, [habilitado, userId, consultadoAlEntrar, estado, activoId]);
}
