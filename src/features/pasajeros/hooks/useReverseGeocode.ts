import { useState, useRef, useCallback, useEffect } from "react";
import { Alert } from "react-native";
import * as Location from "expo-location";
import { buscarLugares, ErrorBusqueda, obtenerDireccionInversa } from "@/features/viajes/services/geocodingService";
import type { PuntoMapa } from "@/features/viajes/types/tiposMapa";

export function useReverseGeocode() {
  const [buscandoDireccion, setBuscandoDireccion] = useState(false);
  const [buscandoUbicacion, setBuscandoUbicacion] = useState(false);
  const consultaRef = useRef(0);
  const peticion = useRef<AbortController | null>(null);
  const editadaRef = useRef(false);

  useEffect(() => {
    return () => {
      consultaRef.current += 1;
      peticion.current?.abort();
    };
  }, []);

  const invalidarConsultas = useCallback(() => {
    consultaRef.current += 1;
    peticion.current?.abort();
    setBuscandoDireccion(false);
    setBuscandoUbicacion(false);
  }, []);

  const geocodificarInversa = useCallback(
    async (punto: PuntoMapa, onDireccionObtenida: (direccion: string) => void) => {
      const numeroConsulta = ++consultaRef.current;
      peticion.current?.abort();
      const control = new AbortController();
      peticion.current = control;
      editadaRef.current = false;
      setBuscandoDireccion(true);

      try {
        const resultados = await Location.reverseGeocodeAsync(punto).catch(() => []);

        if (numeroConsulta !== consultaRef.current || editadaRef.current) {
          return;
        }

        const lugar = resultados[0];
        if (!lugar) {
          const direccion = await obtenerDireccionInversa(punto.latitude, punto.longitude, control.signal);
          if (numeroConsulta === consultaRef.current && !editadaRef.current) onDireccionObtenida(direccion.nombreLegible);
          return;
        }

        const calle = [lugar.street, lugar.streetNumber].filter(Boolean).join(" ");
        const localidad = lugar.district || lugar.city || lugar.subregion;
        const encontrada = [calle || lugar.name, localidad].filter(Boolean).join(", ");

        if (encontrada) {
          onDireccionObtenida(encontrada);
        }
      } catch (error) {
        if (numeroConsulta === consultaRef.current) {
          console.warn("No se pudo obtener la dirección:", error);
        }
      } finally {
        if (numeroConsulta === consultaRef.current) {
          setBuscandoDireccion(false);
        }
      }
    },
    []
  );

  const buscarEnMapa = useCallback(
    async (
      textoDireccion: string,
      onPuntoEncontrado: (coordenadas: { latitude: number; longitude: number }) => void
    ) => {
      const texto = textoDireccion.trim();
      if (!texto) {
        Alert.alert("Escribe una dirección", "Ingresa una calle o referencia para buscarla en el mapa.");
        return;
      }

      setBuscandoUbicacion(true);
      const numeroConsulta = ++consultaRef.current;
      peticion.current?.abort();
      const control = new AbortController();
      peticion.current = control;
      setBuscandoDireccion(false);

      try {
        const resultados = await buscarLugares(texto, undefined, control.signal);
        if (numeroConsulta !== consultaRef.current) return;

        if (resultados.length === 0) {
          Alert.alert(
            "Dirección no encontrada",
            "No encontramos esa dirección. Intenta escribir una referencia más precisa o marca el punto manualmente."
          );
          return;
        }

        const punto = resultados[0].coordenadas;
        if (
          !Number.isFinite(punto.latitude) ||
          !Number.isFinite(punto.longitude) ||
          Math.abs(punto.latitude) > 90 ||
          Math.abs(punto.longitude) > 180
        ) {
          Alert.alert("Ubicación no válida", "No se pudo obtener una ubicación válida para esta dirección.");
          return;
        }

        Alert.alert(
          "Ubicación aproximada encontrada",
          "Altokke encontró una posible ubicación. Verifica el marcador en el mapa antes de guardar.",
          [
            { text: "Cancelar", style: "cancel" },
            {
              text: "Mostrar en el mapa",
              onPress: () => {
                if (numeroConsulta !== consultaRef.current) return;
                consultaRef.current += 1;
                editadaRef.current = true;
                onPuntoEncontrado({
                  latitude: punto.latitude,
                  longitude: punto.longitude,
                });
              },
            },
          ]
        );
      } catch (error) {
        if (numeroConsulta !== consultaRef.current) return;
        Alert.alert("No se pudo buscar", error instanceof ErrorBusqueda ? error.message : "Selecciona el lugar manualmente en el mapa.");
      } finally {
        if (numeroConsulta === consultaRef.current) setBuscandoUbicacion(false);
      }
    },
    []
  );

  return {
    buscandoDireccion,
    buscandoUbicacion,
    geocodificarInversa,
    buscarEnMapa,
    invalidarConsultas,
    marcarEditada: () => {
      editadaRef.current = true;
      invalidarConsultas();
    },
  };
}

export default useReverseGeocode;
