import { type MetodoPago, type TipoServicio, useViaje } from "@/features/viajes/context/ViajeContext";
import { useRutaReal } from "@/features/viajes/hooks/use-ruta-real";
import { calcularMinutos, calcularTarifa, distanciaKm } from "@/features/viajes/utils/viaje";
import { obtenerLugaresViaje, type ViajePasajero } from "../utils/viajePasajero";

type ServicioViaje = Exclude<TipoServicio, "reserva">;
export { type ServicioViaje };

export function useResumenViaje() {
  const { origen, destino, tipoServicio, metodoPago } = useViaje();

  // La ruta por las calles se pide antes del "return null": los hooks se llaman
  // siempre, en el mismo orden, aunque todavía no haya destino.
  const { ruta, esRespaldo: rutaEsRespaldo, cargando: cargandoRuta } = useRutaReal(
    origen.coordenadas,
    destino?.coordenadas
  );

  if (!destino) return null;

  const servicio: ServicioViaje =
    tipoServicio === "reserva" ? "normal" : tipoServicio;

  const coordenadasOrigen = origen.coordenadas;
  const kilometros = distanciaKm(coordenadasOrigen, destino.coordenadas);

  return {
    origen: coordenadasOrigen,
    origenLugar: origen,
    destino,
    servicio,
    metodoPago,
    kilometros,
    tarifa: calcularTarifa(kilometros, servicio),
    minutos: calcularMinutos(kilometros, servicio),
    ruta,
    rutaEsRespaldo,
    cargandoRuta,
  };
}

export function useResumenViajeActivo(viaje: ViajePasajero | null) {
  const lugares = viaje ? obtenerLugaresViaje(viaje) : null;
  const { ruta, esRespaldo: rutaEsRespaldo, cargando: cargandoRuta } = useRutaReal(
    lugares?.origen.coordenadas, lugares?.destino.coordenadas,
  );
  if (!viaje || !lugares) return null;

  const { origen, destino } = lugares;
  const servicio = viaje.tipo_servicio;
  const metodo = viaje.metodo_pago;
  const metodoPago: MetodoPago | null =
    metodo === "efectivo" || metodo === "yape" || metodo === "plin" ? metodo : null;
  const kilometros = viaje.distancia_km ?? distanciaKm(origen.coordenadas, destino.coordenadas);

  return {
    origen: origen.coordenadas,
    origenLugar: origen,
    destino,
    servicio,
    metodoPago,
    tarifa: viaje.tarifa_final ?? viaje.tarifa_estimada,
    tarifaAcordada: viaje.tarifa_final !== null,
    minutos: servicio ? calcularMinutos(kilometros, servicio) : null,
    ruta,
    rutaEsRespaldo,
    cargandoRuta,
  };
}
