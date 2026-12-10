import type { Tables } from "@/shared/types/database.types";
import type { Lugar } from "../constants/pasajero";

export const CAMPOS_VIAJE_PASAJERO =
  "id, pasajero_id, conductor_id, creado_en, aceptado_en, estado, actualizado_en, cancelado_por, motivo_cancelacion, origen_texto, destino_texto, origen_lat, origen_lng, destino_lat, destino_lng, distancia_km, tipo_servicio, metodo_pago, tarifa_estimada, tarifa_final, paga_con, vuelto_estimado, pago_estado, finalizado_en, iniciado_en, fin_viaje";

export type ViajePasajero = Pick<Tables<"viajes">,
  "id" | "pasajero_id" | "conductor_id" | "creado_en" | "aceptado_en" | "estado" |
  "actualizado_en" | "cancelado_por" | "motivo_cancelacion" |
  "origen_texto" | "destino_texto" | "origen_lat" | "origen_lng" |
  "destino_lat" | "destino_lng" | "distancia_km" | "tipo_servicio" |
  "metodo_pago" | "tarifa_estimada" | "tarifa_final" | "paga_con" |
  "vuelto_estimado" | "pago_estado" | "finalizado_en"
> & { iniciado_en?: string | null; fin_viaje?: string | null };

export function horasRegistradasViaje(viaje: Pick<ViajePasajero, "iniciado_en" | "finalizado_en" | "fin_viaje">) {
  const leer = (valor: string | null | undefined) => {
    if (!valor) return null;
    const fecha = new Date(valor);
    return Number.isFinite(fecha.getTime()) ? fecha : null;
  };
  return { inicio: leer(viaje.iniciado_en), fin: leer(viaje.finalizado_en) ?? leer(viaje.fin_viaje) };
}

export type EstadoRecuperacion = "verificando" | "existente" | "ausente" | "error";
export type RutaViajePasajero = "/mapa" | "/destino" | "/buscando-conductor" | "/viaje-activo" | "/calificacion";

export const ESTADOS_VIAJE_EN_CURSO = [
  "buscando", "aceptado", "en_camino_origen", "esperando_pasajero", "en_viaje",
] as const;

export function crearLugarViaje(
  id: string, texto: string, latitud: unknown, longitud: unknown,
): Lugar | undefined {
  if (typeof latitud !== "number" || !Number.isFinite(latitud) || Math.abs(latitud) > 90 ||
      typeof longitud !== "number" || !Number.isFinite(longitud) || Math.abs(longitud) > 180) {
    return undefined;
  }
  return { id, nombre: texto, detalle: texto, coordenadas: { latitude: latitud, longitude: longitud } };
}

export function obtenerLugaresViaje(viaje: ViajePasajero) {
  const origen = crearLugarViaje(
    `origen-viaje-${viaje.id}`, viaje.origen_texto || "Origen registrado", viaje.origen_lat, viaje.origen_lng,
  );
  const destino = crearLugarViaje(
    `destino-viaje-${viaje.id}`, viaje.destino_texto || "Destino registrado", viaje.destino_lat, viaje.destino_lng,
  );
  return origen && destino ? { origen, destino } : null;
}

export function rutaPorEstadoViaje(estado: ViajePasajero["estado"]): RutaViajePasajero | null {
  switch (estado) {
    case "buscando":
      return "/buscando-conductor";
    case "aceptado":
    case "en_camino_origen":
    case "esperando_pasajero":
    case "en_viaje":
      return "/viaje-activo";
    case "cancelado_pasajero":
    case "cancelado_conductor":
      return "/mapa";
    case "finalizado":
      return "/calificacion";
    default:
      return null;
  }
}

export function esRutaDeSeguimiento(ruta: string) {
  return ruta === "/buscando-conductor" || ruta === "/viaje-activo" || ruta === "/calificacion";
}

export function decidirNavegacionPasajero({
  rutaActual, recuperacion, viaje, abrirDesdeMapa, hayDestino,
}: {
  rutaActual: string;
  recuperacion: EstadoRecuperacion;
  viaje: ViajePasajero | null;
  abrirDesdeMapa: boolean;
  hayDestino: boolean;
}): RutaViajePasajero | null {
  const seguimiento = esRutaDeSeguimiento(rutaActual);
  if (recuperacion === "ausente") {
    if (seguimiento) return "/mapa";
    return rutaActual === "/confirmar-viaje" && !hayDestino ? "/destino" : null;
  }
  if (recuperacion !== "existente" || !viaje) return null;
  if (rutaActual === "/viaje-activo" && viaje.estado === "finalizado") return null;

  const preparando = rutaActual === "/destino" || rutaActual === "/confirmar-viaje";
  if (!seguimiento && !preparando && !(rutaActual === "/mapa" && abrirDesdeMapa)) return null;
  const destino = rutaPorEstadoViaje(viaje.estado);
  return destino === rutaActual ? null : destino;
}

export function crearControlNavegacionViaje() {
  let salida: string | null = null;
  let destino: string | null = null;

  return (versionCuenta: number, rutaActual: string, nuevaRuta: RutaViajePasajero | null, navegar: (ruta: RutaViajePasajero) => void) => {
    const origen = `${versionCuenta}:${rutaActual}`;
    if (salida !== origen) {
      salida = origen;
      destino = null;
    }
    if (!nuevaRuta || nuevaRuta === rutaActual || destino !== null) return false;
    destino = nuevaRuta;
    navegar(nuevaRuta);
    return true;
  };
}
