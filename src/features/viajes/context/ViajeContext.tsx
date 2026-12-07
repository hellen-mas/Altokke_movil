import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import * as Location from "expo-location";
import { router, usePathname, useRootNavigationState } from "expo-router";
import { AppState } from "react-native";
import { useShallow } from "zustand/react/shallow";
import {
  useViajeStore,
  type TipoServicio,
  type MetodoPago,
} from "../store/viajeStore";
import type { Lugar, ViajeHistorial } from "@/features/viajes/constants/pasajero";
import type { PuntoMapa } from "../types/tiposMapa";
import { useViajeEnVivo, type EstadoConexionViaje } from "../hooks/use-viaje-en-vivo";
import { useCancelacionConductor } from "../hooks/useCancelacionConductor";
import {
  crearControlNavegacionViaje, decidirNavegacionPasajero, esRutaDeSeguimiento, rutaPorEstadoViaje,
  type EstadoRecuperacion, type ViajePasajero,
} from "../utils/viajePasajero";

export { type TipoServicio, type MetodoPago };

export type ViajeContextType = {
  tipoServicio: TipoServicio;
  setTipoServicio: (valor: TipoServicio | ((prev: TipoServicio) => TipoServicio)) => void;
  metodoPago: MetodoPago;
  setMetodoPago: (valor: MetodoPago | ((prev: MetodoPago) => MetodoPago)) => void;
  origen: Lugar;
  setOrigen: (valor: Lugar | ((prev: Lugar) => Lugar)) => void;
  ubicacionActual: PuntoMapa | null;
  siguiendoUbicacion: boolean;
  errorUbicacion: string | null;
  destino: Lugar | null;
  setDestino: (valor: Lugar | null | ((prev: Lugar | null) => Lugar | null)) => void;
  historial: ViajeHistorial[];
  cargandoHistorial: boolean;
  errorHistorial: string | null;
  viajeActivo: ViajePasajero | null;
  viajeActivoId: string | null;
  recuperacion: EstadoRecuperacion;
  versionCuenta: number;
  limpiarViaje: (viajeId: string, versionCuenta: number) => void;
  registrarViaje: (viajeId: string, versionCuenta: number, viaje: Omit<ViajeHistorial, "id" | "fecha">) => void;
  recargarHistorial: () => Promise<void>;
};

const SeguimientoViajeContext = createContext({
  conectado: false,
  conexionViaje: "conectando" as EstadoConexionViaje,
  appActiva: false,
  abrirViaje: () => {},
});

export function useSeguimientoViaje() {
  return useContext(SeguimientoViajeContext);
}

export function useClaveViaje() {
  return useViajeStore((s) => `${s.versionCuenta}:${s.viajeActivo?.id ?? ""}`);
}

export function ViajeProvider({ children }: { children: ReactNode }) {
  const [appActiva, setAppActiva] = useState(
    AppState.currentState === null || AppState.currentState === "active",
  );
  const { usuarioId, versionCuenta, viajeActivo, recuperacion, hayDestino } = useViajeStore(useShallow((s) => ({
    usuarioId: s.usuarioId,
    versionCuenta: s.versionCuenta,
    viajeActivo: s.viajeActivo,
    recuperacion: s.recuperacion,
    hayDestino: Boolean(s.destino),
  })));
  const viajeActivoId = viajeActivo?.id ?? null;
  const viajeFinalizado = viajeActivo?.estado === "finalizado";
  const setUbicacionActual = useViajeStore((s) => s.setUbicacionActual);
  const setSiguiendoUbicacion = useViajeStore((s) => s.setSiguiendoUbicacion);
  const setErrorUbicacion = useViajeStore((s) => s.setErrorUbicacion);
  const rutaActual = usePathname();
  const navegacionLista = Boolean(useRootNavigationState()?.key);
  const seguimientoVisible = navegacionLista && appActiva &&
    (rutaActual === "/mapa" || esRutaDeSeguimiento(rutaActual));
  const conexionViaje = useViajeEnVivo(viajeActivoId, versionCuenta, seguimientoVisible);
  useCancelacionConductor(navegacionLista && appActiva && Boolean(usuarioId));
  const [controlarNavegacion] = useState(crearControlNavegacionViaje);
  const cuentaRecuperada = useRef<number | null>(null);

  useEffect(() => {
    const suscripcion = AppState.addEventListener("change", (estado) => {
      setAppActiva(estado === "active");
    });

    return () => {
      suscripcion.remove();
    };
  }, []);

  useEffect(() => {
    if (usuarioId) void useViajeStore.getState().recargarHistorial();
  }, [usuarioId, versionCuenta]);

  useEffect(() => {
    if (usuarioId && appActiva) void useViajeStore.getState().recuperarViajeActivo();
  }, [usuarioId, versionCuenta, appActiva]);

  useEffect(() => {
    if (!navegacionLista || !usuarioId || !appActiva) return;
    // El efecto de primer plano puede haber iniciado una verificación después de este render.
    const actual = useViajeStore.getState();
    if (actual.versionCuenta !== versionCuenta || actual.recuperacion !== recuperacion ||
        actual.viajeActivo !== viajeActivo || Boolean(actual.destino) !== hayDestino) return;
    const abrirDesdeMapa = cuentaRecuperada.current !== versionCuenta;
    const destino = decidirNavegacionPasajero({
      rutaActual, recuperacion, viaje: viajeActivo, abrirDesdeMapa, hayDestino,
    });
    if ((recuperacion === "existente" || recuperacion === "ausente") &&
        (rutaActual === "/mapa" || esRutaDeSeguimiento(rutaActual) || destino)) {
      cuentaRecuperada.current = versionCuenta;
    }
    controlarNavegacion(versionCuenta, rutaActual, destino, (ruta) => {
      if (ruta === "/mapa") router.dismissTo(ruta);
      else if (rutaActual === "/mapa") router.push(ruta);
      else router.replace(ruta);
    });
  }, [navegacionLista, appActiva, usuarioId, versionCuenta, rutaActual, recuperacion, viajeActivo, hayDestino, controlarNavegacion]);

  const abrirViaje = useCallback(() => {
    if (!navegacionLista) return;
    const actual = useViajeStore.getState();
    if (actual.versionCuenta !== versionCuenta || actual.recuperacion !== "existente" || !actual.viajeActivo) return;
    cuentaRecuperada.current = versionCuenta;
    controlarNavegacion(versionCuenta, rutaActual, rutaPorEstadoViaje(actual.viajeActivo.estado), (ruta) => {
      if (esRutaDeSeguimiento(rutaActual)) router.replace(ruta);
      else router.push(ruta);
    });
  }, [controlarNavegacion, navegacionLista, rutaActual, versionCuenta]);

  // Mantener seguimiento GPS mientras exista un viaje activo
  useEffect(() => {
    if (!viajeActivoId || !usuarioId || !appActiva || viajeFinalizado) {
      setSiguiendoUbicacion(false);
      return;
    }

    let activo = true;
    let seguimiento: Location.LocationSubscription | null = null;
    const vigente = () => {
      const estado = useViajeStore.getState();
      return activo && estado.versionCuenta === versionCuenta && estado.viajeActivo?.id === viajeActivoId &&
        estado.viajeActivo.estado !== "finalizado";
    };

    const iniciarSeguimiento = async () => {
      try {
        const permisos = await Location.getForegroundPermissionsAsync();
        if (!vigente()) return;

        if (permisos.status !== "granted") {
          setErrorUbicacion("Activa el permiso de ubicación para seguir tu posición.");
          return;
        }

        const sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 5000,
            distanceInterval: 10,
          },
          (posicion) => {
            if (!vigente()) return;
            setUbicacionActual({
              latitude: posicion.coords.latitude,
              longitude: posicion.coords.longitude,
            });
            setErrorUbicacion(null);
          }
        );

        if (!vigente()) {
          sub.remove();
          return;
        }

        seguimiento = sub;
        setSiguiendoUbicacion(true);
      } catch (error) {
        if (!vigente()) return;
        console.warn("No se pudo iniciar el GPS en ViajeProvider:", error);
        setErrorUbicacion("No fue posible iniciar el seguimiento de ubicación.");
      }
    };

    void iniciarSeguimiento();

    return () => {
      activo = false;
      seguimiento?.remove();
      seguimiento = null;
      if (useViajeStore.getState().versionCuenta === versionCuenta) setSiguiendoUbicacion(false);
    };
  }, [viajeActivoId, viajeFinalizado, usuarioId, versionCuenta, appActiva,
    setUbicacionActual, setSiguiendoUbicacion, setErrorUbicacion]);

  return (
    <SeguimientoViajeContext.Provider value={{ conectado: conexionViaje === "conectado", conexionViaje, appActiva, abrirViaje }}>
      {children}
    </SeguimientoViajeContext.Provider>
  );
}

export function useViaje(): ViajeContextType {
  return useViajeStore(
    useShallow((s) => ({
      tipoServicio: s.tipoServicio,
      setTipoServicio: s.setTipoServicio,
      metodoPago: s.metodoPago,
      setMetodoPago: s.setMetodoPago,
      origen: s.origen,
      setOrigen: s.setOrigen,
      ubicacionActual: s.ubicacionActual,
      siguiendoUbicacion: s.siguiendoUbicacion,
      errorUbicacion: s.errorUbicacion,
      destino: s.destino,
      setDestino: s.setDestino,
      historial: s.historial,
      cargandoHistorial: s.cargandoHistorial,
      errorHistorial: s.errorHistorial,
      viajeActivo: s.viajeActivo,
      viajeActivoId: s.viajeActivo?.id ?? null,
      recuperacion: s.recuperacion,
      versionCuenta: s.versionCuenta,
      limpiarViaje: s.limpiarViaje,
      registrarViaje: s.registrarViaje,
      recargarHistorial: s.recargarHistorial,
    }))
  );
}
