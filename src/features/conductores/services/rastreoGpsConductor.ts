import AsyncStorage from "@react-native-async-storage/async-storage";
import * as TaskManager from "expo-task-manager";
import * as Location from "expo-location";
import { Platform } from "react-native";
import { useUbicacionConductor } from "@/features/conductores/store/ubicacionConductorStore";
import { conductorService } from "./conductorService";

export type ResultadoRastreo = "activo" | "sin_permiso_bg" | "no_disponible";

/** Revisa GPS y permiso. Con "pedir" muestra el diálogo del sistema si hace falta. */
export async function revisarImpedimentoGps(
  pedir: boolean
): Promise<"gps_apagado" | "sin_permiso" | null> {
  if (!(await Location.hasServicesEnabledAsync())) return "gps_apagado";
  let permiso = await Location.getForegroundPermissionsAsync();
  if (!permiso.granted && pedir) permiso = await Location.requestForegroundPermissionsAsync();
  return permiso.granted ? null : "sin_permiso";
}

export const TAREA_RASTREO_GPS_CONDUCTOR = "ALTOKKE_RASTREO_GPS_CONDUCTOR";
const CLAVE_CONDUCTOR_RASTREO = "@altokke:rastreo_conductor_id";

let idConductorActivo: string | null = null;
let operacionRastreo: Promise<unknown> = Promise.resolve();
let envioGps: Promise<void> = Promise.resolve();
let ultimaMuestraEnCola: { conductorId: string; hora: number } | null = null;

export function publicarPosicionConductor(conductorId: string, posicion: Location.LocationObject) {
  const { coords, timestamp } = posicion;
  if (!Number.isFinite(timestamp) || Date.now() - timestamp > 30000 ||
      ultimaMuestraEnCola?.conductorId === conductorId && timestamp <= ultimaMuestraEnCola.hora) {
    return Promise.resolve(false);
  }
  const muestra = { conductorId, hora: timestamp };
  ultimaMuestraEnCola = muestra;
  const envio = envioGps.then(async () => {
    if (ultimaMuestraEnCola !== muestra || Date.now() - timestamp > 30000) return false;
    await conductorService.actualizarUbicacion(conductorId, coords.latitude, coords.longitude);
    return true;
  });
  envioGps = envio.then(() => {}, () => {});
  return envio;
}

/**
 * Configura las referencias en memoria y persistencia para soportar Headless JS en Android.
 */
async function configurarRastreoConductor(conductorId: string | null) {
  idConductorActivo = conductorId;
  if (conductorId) {
    await AsyncStorage.setItem(CLAVE_CONDUCTOR_RASTREO, conductorId);
  } else {
    await AsyncStorage.removeItem(CLAVE_CONDUCTOR_RASTREO);
  }
}

async function resolverConductorActivo(): Promise<string | null> {
  if (idConductorActivo) return idConductorActivo;
  try {
    const guardado = await AsyncStorage.getItem(CLAVE_CONDUCTOR_RASTREO);
    return guardado;
  } catch {
    return null;
  }
}

if (!TaskManager.isTaskDefined(TAREA_RASTREO_GPS_CONDUCTOR)) {
  TaskManager.defineTask(TAREA_RASTREO_GPS_CONDUCTOR, async ({ data, error }) => {
    if (error) {
      console.warn("Aviso en tarea de rastreo GPS en segundo plano:", error.message);
      useUbicacionConductor.getState().setProblema("sin_gps");
      return;
    }

    if (data) {
      const { locations } = data as { locations: Location.LocationObject[] };
      const ultimaUbicacion = locations?.reduce<Location.LocationObject | undefined>((ultima, muestra) =>
        !ultima || muestra.timestamp > ultima.timestamp ? muestra : ultima, undefined);
      const conductorId = await resolverConductorActivo();

      if (ultimaUbicacion && conductorId) {
        const { coords, timestamp } = ultimaUbicacion;
        if (!Number.isFinite(timestamp) || Date.now() - timestamp > 30000) return;
        useUbicacionConductor.getState().setPosicion({
          latitude: coords.latitude,
          longitude: coords.longitude,
        }, timestamp);
        try {
          if (await publicarPosicionConductor(conductorId, ultimaUbicacion)) {
            useUbicacionConductor.getState().envioCorrecto();
          }
        } catch (err) {
          console.warn("No se pudo transmitir ubicación GPS en segundo plano:", err);
          useUbicacionConductor.getState().setProblema("sin_envio");
        }
      }
    }
  });
}

/**
 * Inicia el Foreground Service en Android / background updates en iOS durante un viaje activo.
 */
export function iniciarRastreoSegundoPlano(conductorId: string): Promise<ResultadoRastreo> {
  const inicio = operacionRastreo.then(() => iniciarTarea(conductorId));
  operacionRastreo = inicio;
  return inicio;
}

async function iniciarTarea(conductorId: string): Promise<ResultadoRastreo> {
  try {
    if (await revisarImpedimentoGps(true)) return "no_disponible";

    if (!(await TaskManager.isAvailableAsync())) return "no_disponible";
    await configurarRastreoConductor(conductorId);
    if (await Location.hasStartedLocationUpdatesAsync(TAREA_RASTREO_GPS_CONDUCTOR)) return "activo";

    const opciones: Location.LocationTaskOptions = {
      accuracy: Location.Accuracy.High,
      timeInterval: 5000,
      distanceInterval: 15,
      deferredUpdatesInterval: 5000,
      showsBackgroundLocationIndicator: true,
      foregroundService: Platform.OS === "android" ? {
        notificationTitle: "Altokke Conductor - Viaje en curso",
        notificationBody: "Compartiendo ubicación en tiempo real para tu seguridad.",
        notificationColor: "#047857",
      } : undefined,
    };

    await Location.startLocationUpdatesAsync(TAREA_RASTREO_GPS_CONDUCTOR, opciones);
    return "activo";
  } catch (error) {
    console.warn("No se pudo activar el servicio de ubicación en segundo plano:", error);
    // Expo Go en iPhone no trae el modo de segundo plano: no es culpa del permiso
    if (String(error).includes("has not been configured")) return "no_disponible";
    // Solo se consulta el permiso para explicar la causa; no se pide
    const permiso = await Location.getBackgroundPermissionsAsync().catch(() => null);
    return permiso && !permiso.granted ? "sin_permiso_bg" : "no_disponible";
  }
}

/**
 * Detiene el Foreground Service y la tarea de segundo plano de manera limpia.
 */
export function detenerRastreoSegundoPlano(): Promise<void> {
  const detencion = operacionRastreo.then(detenerTarea);
  operacionRastreo = detencion;
  return detencion;
}

async function detenerTarea(): Promise<void> {
  try {
    if (await TaskManager.isAvailableAsync() &&
        await Location.hasStartedLocationUpdatesAsync(TAREA_RASTREO_GPS_CONDUCTOR)) {
      await Location.stopLocationUpdatesAsync(TAREA_RASTREO_GPS_CONDUCTOR);
    }
  } catch (error) {
    console.warn("Aviso al detener la tarea de ubicación en segundo plano:", error);
  } finally {
    await configurarRastreoConductor(null).catch((error) => {
      console.warn("No se pudo limpiar el conductor del rastreo GPS:", error);
    });
  }
}
