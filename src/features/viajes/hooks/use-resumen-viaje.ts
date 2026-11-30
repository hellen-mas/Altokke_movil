import { TipoServicio, useViaje } from "@/features/viajes/context/ViajeContext";
import { useRutaReal } from "@/features/viajes/hooks/use-ruta-real";
import { calcularMinutos, calcularTarifa, distanciaKm } from "@/features/viajes/utils/viaje";

export type ServicioViaje = Exclude<TipoServicio, "reserva">;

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
