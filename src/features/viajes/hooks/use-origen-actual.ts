import * as Location from "expo-location";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { ORIGEN_EJEMPLO } from "../constants/pasajero";
import { useSeguimientoViaje } from "../context/ViajeContext";
import { coordenadasValidas, obtenerDireccionInversa } from "../services/geocodingService";
import { useViajeStore } from "../store/viajeStore";
import type { PuntoMapa } from "../types/tiposMapa";
import { distanciaKm } from "../utils/viaje";

const ID_GPS = "ubicacion-actual";
const INTERVALO_REVISION_MS = 8000;
const DISTANCIA_DIRECCION_KM = 0.1;
const INTERVALO_DIRECCION_MS = 20000;

function usaOrigenAutomatico(id: string) {
  return id === ORIGEN_EJEMPLO.id || id === ID_GPS;
}

export function useOrigenActual() {
  const enfocada = useIsFocused();
  const { appActiva } = useSeguimientoViaje();
  const versionCuenta = useViajeStore((s) => s.versionCuenta);
  const disponible = useViajeStore((s) => s.recuperacion === "ausente" && Boolean(s.usuarioId));
  const [avisoCuenta, setAvisoCuenta] = useState<number | null>(null);
  const [fallo, setFallo] = useState<{ cuenta: number; mensaje: string; ajustes?: boolean } | null>(null);
  const rechazoCuenta = useRef<number | null>(null);
  const sesionRef = useRef<{ revisar: () => Promise<void>; aceptar: () => Promise<void> } | null>(null);

  useEffect(() => {
    if (!enfocada || !appActiva || !disponible) return;
    let activa = true;
    let comprobando = false;
    let iniciando = false;
    let suscripcion: Location.LocationSubscription | null = null;
    let ultimaMuestra = -Infinity;
    let generacion = 0;
    let direccion: { punto: PuntoMapa; hora: number } | null = null;

    const vigente = () => {
      const estado = useViajeStore.getState();
      return activa && estado.versionCuenta === versionCuenta && estado.recuperacion === "ausente" && Boolean(estado.usuarioId);
    };

    const avisar = (mensaje: string, ajustes = false) => {
      const estado = useViajeStore.getState();
      estado.setUbicacionActual(null);
      estado.setOrigen((origen) => origen.id === ID_GPS ? ORIGEN_EJEMPLO : origen);
      setFallo({ cuenta: versionCuenta, mensaje, ajustes });
    };

    const aplicar = (posicion: Location.LocationObject, turno: number) => {
      if (!vigente() || turno !== generacion || !Number.isFinite(posicion.timestamp) ||
          posicion.timestamp <= ultimaMuestra || Date.now() - posicion.timestamp > 30000) return;
      const punto = { latitude: posicion.coords.latitude, longitude: posicion.coords.longitude };
      if (!coordenadasValidas(punto)) return;
      ultimaMuestra = posicion.timestamp;
      const estado = useViajeStore.getState();
      estado.setUbicacionActual(punto);
      setFallo(null);
      if (!usaOrigenAutomatico(estado.origen.id)) return;
      estado.setOrigen((anterior) => ({
        ...anterior,
        id: ID_GPS,
        nombre: anterior.id === ID_GPS ? anterior.nombre : "Ubicación actual",
        detalle: anterior.id === ID_GPS ? anterior.detalle : "Recojo aproximado",
        coordenadas: punto,
      }));
      const ahora = Date.now();
      if (direccion && (ahora - direccion.hora < INTERVALO_DIRECCION_MS ||
          distanciaKm(direccion.punto, punto) < DISTANCIA_DIRECCION_KM)) return;
      const solicitud = { punto, hora: ahora };
      direccion = solicitud;
      void obtenerDireccionInversa(punto.latitude, punto.longitude).then((resultado) => {
        if (!vigente() || turno !== generacion || direccion !== solicitud) return;
        estado.setOrigen((origen) =>
          origen.id === ID_GPS && distanciaKm(origen.coordenadas, punto) < DISTANCIA_DIRECCION_KM
            ? {
                ...origen,
                nombre: resultado.nombreLegible,
                detalle: resultado.ciudad || resultado.barrio || "Recojo aproximado",
              }
            : origen
        );
      }).catch(() => {
        // El punto ya está disponible con una etiqueta legible.
      });
    };

    const detener = () => {
      generacion++;
      suscripcion?.remove();
      suscripcion = null;
      direccion = null;
    };

    const iniciar = async () => {
      if (suscripcion || iniciando) return;
      iniciando = true;
      const turno = ++generacion;
      const sinLectura = () => {
        if (vigente() && turno === generacion) {
          avisar("No pudimos leer tu ubicación. Reintenta o elige el punto en el mapa.");
        }
      };
      try {
        // La primera lectura y el observador comparten el filtro de tiempo de muestra.
        const anterior = ultimaMuestra;
        void Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
          .then((posicion) => aplicar(posicion, turno))
          .catch(() => { if (ultimaMuestra === anterior) sinLectura(); });
        const nueva = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 5000, distanceInterval: 15 },
          (posicion) => aplicar(posicion, turno),
          sinLectura,
        );
        if (!vigente() || turno !== generacion) nueva.remove();
        else suscripcion = nueva;
      } catch {
        sinLectura();
      } finally {
        iniciando = false;
      }
    };

    const revisar = async () => {
      if (!vigente() || comprobando) return;
      comprobando = true;
      try {
        const permiso = await Location.getForegroundPermissionsAsync();
        if (!vigente()) return;
        if (!permiso.granted) {
          detener();
          const automatico = usaOrigenAutomatico(useViajeStore.getState().origen.id);
          if (automatico && permiso.canAskAgain && rechazoCuenta.current !== versionCuenta) {
            setAvisoCuenta(versionCuenta);
          }
          avisar("Autoriza la ubicación o selecciona el punto de recojo manualmente.", !permiso.canAskAgain);
          return;
        }
        setAvisoCuenta(null);
        const habilitada = await Location.hasServicesEnabledAsync();
        if (!vigente()) return;
        if (!habilitada) {
          detener();
          avisar("La ubicación del dispositivo está desactivada. Actívala o elige el recojo manualmente.");
          return;
        }
        // No sostener la revisión mientras se resuelve una suscripción del sistema.
        void iniciar();
      } catch {
        if (vigente()) avisar("No pudimos comprobar la ubicación del dispositivo.");
      } finally {
        comprobando = false;
      }
    };

    const sesion = {
      revisar,
      aceptar: async () => {
        try {
          const permiso = await Location.requestForegroundPermissionsAsync();
          if (!vigente()) return;
          if (!permiso.granted) rechazoCuenta.current = versionCuenta;
          await revisar();
        } catch {
          if (vigente()) avisar("No pudimos solicitar permiso de ubicación.");
        }
      },
    };
    sesionRef.current = sesion;
    void revisar();
    const intervalo = setInterval(() => void revisar(), INTERVALO_REVISION_MS);
    return () => {
      activa = false;
      detener();
      clearInterval(intervalo);
      if (sesionRef.current === sesion) sesionRef.current = null;
    };
  }, [enfocada, appActiva, disponible, versionCuenta]);

  const aceptarDivulgacion = () => {
    setAvisoCuenta(null);
    return sesionRef.current?.aceptar();
  };
  const rechazarDivulgacion = () => {
    setAvisoCuenta(null);
    rechazoCuenta.current = versionCuenta;
  };
  const reintentarGps = () => {
    if (fallo?.cuenta === versionCuenta && fallo.ajustes) {
      void Linking.openSettings().catch(() => sesionRef.current?.revisar());
    } else {
      rechazoCuenta.current = null;
      void sesionRef.current?.revisar();
    }
  };

  return {
    mostrarDivulgacion: enfocada && disponible && avisoCuenta === versionCuenta,
    aceptarDivulgacion,
    rechazarDivulgacion,
    errorGps: disponible && fallo?.cuenta === versionCuenta ? fallo.mensaje : null,
    reintentarGps,
  };
}
