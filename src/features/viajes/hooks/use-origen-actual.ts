import * as Location from "expo-location";
import { useEffect } from "react";
import { ORIGEN_EJEMPLO } from "../constants/pasajero";
import { useViajeStore } from "../store/viajeStore";
import { obtenerDireccionInversa } from "../services/geocodingService";

export function useOrigenActual() {
    const setOrigen = useViajeStore((s) => s.setOrigen);

    useEffect(() => {
      //solo se calcula si todavia no hay un origen real elegido.
      if (useViajeStore.getState().origen.id !== ORIGEN_EJEMPLO.id) return;
      
      let activo = true;

      const obtener = async () => {
        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== "granted" || !activo) return;

            const ubicacion = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.Balanced,
            }); 
            if(!activo) return;

            const coordenadas = {
                latitude: ubicacion.coords.latitude,
                longitude: ubicacion.coords.longitude,
            };

            setOrigen((anterior) =>
                anterior.id === ORIGEN_EJEMPLO.id ?{
                    id: "ubicacion-actual",
                    nombre: "Ubicación actual",
                    detalle: "Obteniendo dirección...",
                    coordenadas,
                }
                : anterior
            );

            try {
                const dir = await obtenerDireccionInversa(
                    coordenadas.latitude,
                    coordenadas.longitude
                );
                if (!activo) return;

                setOrigen((anterior) =>
                    anterior.id === "ubicacion-actual" ? {
                        ...anterior, nombre: dir.nombreLegible, detalle: dir.ciudad
                    }
                    : anterior
                );
            } catch {
                if(!activo) return;
                setOrigen((anterior) =>
                    anterior.id === "ubicacion-actual" ? {
                        ...anterior, detalle: "Coordenadas GPS obtenidas"
                    }
                    : anterior
                );
            }
        } catch (error) {
            console.warn("No se pudo obtener la ubicación GPS:", error);
        }
      };

      void obtener();

      return () => {
        activo = false;
      }
    }, [setOrigen])
    
}