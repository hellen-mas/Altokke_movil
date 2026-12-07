import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import {
  conductorService,
  type DatosVehiculo,
  type PerfilConductor,
} from "@/features/conductores/services/conductorService";
import { perfilSinDatos } from "@/features/conductores/utils/perfilConductor";
import { mapearErrorDatabase } from "@/shared/utils/erroresDatabase";
import { extraerDatosUsuario } from "@/shared/utils/usuario";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

type DatosPerfil = Parameters<typeof conductorService.actualizarPerfilConductor>[1];

// La clave incluye el userId: cada cuenta tiene su propia entrada en la caché.
export const clavePerfilConductor = (userId: string | null) =>
  ["perfil-conductor", userId] as const;

export function usePerfilConductor() {
  const { user, userId } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = clavePerfilConductor(userId);

  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => conductorService.obtenerPerfilConductor(userId!),
    enabled: !!userId,
    retry: 1,
    networkMode: "always", // sin internet debe fallar y avisar, no quedarse cargando
  });

  // Si un refresco falla, TanStack conserva el último perfil leído en "data"
  const perfil: PerfilConductor = data
    ? { ...data, correo: user?.email ?? "" }
    : perfilSinDatos(userId ?? "", extraerDatosUsuario(user, "Conductor"));

  // Tras guardar, el perfil queda "viejo" y TanStack lo vuelve a pedir.
  const invalidarPerfil = () => queryClient.invalidateQueries({ queryKey });

  const mutacionPerfil = useMutation({
    mutationFn: (datos: DatosPerfil) => {
      if (!userId) throw new Error("No hay sesión activa");
      return conductorService.actualizarPerfilConductor(userId, datos);
    },
    onSuccess: (_, datos) => {
      // Lo que el servidor ya confirmó se muestra aunque falle el refresco
      queryClient.setQueryData<PerfilConductor>(queryKey, (previo) =>
        previo && {
          ...previo,
          enLinea: datos.enLinea ?? previo.enLinea,
          telefono: datos.telefono ?? previo.telefono,
        }
      );
      return invalidarPerfil();
    },
  });

  const mutacionVehiculo = useMutation({
    mutationFn: (datos: DatosVehiculo) => {
      if (!userId) throw new Error("No hay sesión activa");
      return conductorService.registrarVehiculo(userId, datos);
    },
    onSuccess: invalidarPerfil,
  });

  return {
    perfil,
    /** true cuando "perfil" viene de la base de datos y no solo de la sesión */
    disponible: Boolean(data),
    cargando: isFetching,
    /** Mensaje solo cuando no se pudo leer y no hay ningún perfil que mostrar */
    error: !data && error ? mapearErrorDatabase(error, "No pudimos cargar tu perfil.") : null,
    desactualizado: Boolean(data && error),
    recargar: refetch,
    actualizarPerfil: mutacionPerfil.mutateAsync,
    actualizarVehiculo: mutacionVehiculo.mutateAsync,
  };
}
