import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { conductorService } from "@/features/conductores/services/conductorService";
import {
  aplicarCambioViaje,
  quitarViaje,
  resolverEstadoViaje,
  type RecuperacionViaje,
  type ViajeConductor,
} from "@/features/conductores/utils/recuperacionViaje";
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
  };
}

/** Al abrir el módulo, lleva una sola vez a la carrera o al cobro que quedó pendiente. */
export function useRedirigirAlViajePendiente(habilitado: boolean) {
  const { userId } = useAuth();
  const { estado, consultadoAlEntrar } = useViajeConductor();
  const resueltoPara = useRef<string | null>(null);

  useEffect(() => {
    if (!habilitado || !userId || !consultadoAlEntrar) return;
    // Si falló o sigue cargando, se espera a tener una respuesta válida
    if (estado === "cargando" || estado === "error") return;
    if (resueltoPara.current === userId) return;

    resueltoPara.current = userId;
    if (estado === "activo" || estado === "cobro") {
      router.navigate("/conductor/viaje-activo");
    }
  }, [habilitado, userId, consultadoAlEntrar, estado]);
}
