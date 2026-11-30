import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";
import { ORIGEN_EJEMPLO } from "../constants/pasajero";
import { useViajeStore } from "../store/viajeStore";
import { obtenerDireccionInversa } from "../services/geocodingService";

/**
 * Toma la ubicación actual del pasajero como punto de recojo.
 * Si todavía no dio permiso de ubicación, primero se muestra el aviso de privacidad
 * (divulgación prominente) y recién al aceptarlo se pide el permiso del sistema.
 * Devuelve lo necesario para pintar <ModalDivulgacionUbicacion />.
 */
export function useOrigenActual() {
    const setOrigen = useViajeStore((s) => s.setOrigen);
    const [mostrarDivulgacion, setMostrarDivulgacion] = useState(false);
    // Evita actualizar el origen si la pantalla ya se cerró
    const activoRef = useRef(true);

    const obtenerUbicacion = useCallback(async () => {
        try {
            const ubicacion = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.Balanced,
            });
            if (!activoRef.current) return;

            const coordenadas = {
                latitude: ubicacion.coords.latitude,
                longitude: ubicacion.coords.longitude,
            };

            setOrigen((anterior) =>
                anterior.id === ORIGEN_EJEMPLO.id ? {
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
                if (!activoRef.current) return;

                setOrigen((anterior) =>
                    anterior.id === "ubicacion-actual" ? {
                        ...anterior,
                        nombre: dir.nombreLegible,
                        detalle: dir.ciudad || dir.barrio,
                    }
                    : anterior
                );
            } catch {
                if (!activoRef.current) return;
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
    }, [setOrigen]);

    useEffect(() => {
        activoRef.current = true;

        // Solo se calcula si todavía no hay un origen real elegido.
        if (useViajeStore.getState().origen.id !== ORIGEN_EJEMPLO.id) return;

        const verificarPermiso = async () => {
            try {
                const { status } = await Location.getForegroundPermissionsAsync();
                if (!activoRef.current) return;

                if (status === "granted") {
                    await obtenerUbicacion();
                } else {
                    setMostrarDivulgacion(true);
                }
            } catch (error) {
                console.warn("Error al comprobar permisos de ubicación:", error);
            }
        };

        void verificarPermiso();

        return () => {
            activoRef.current = false;
        };
    }, [obtenerUbicacion]);

    // El pasajero aceptó el aviso: ahora sí se pide el permiso del sistema
    const aceptarDivulgacion = async () => {
        setMostrarDivulgacion(false);
        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status === "granted") {
                await obtenerUbicacion();
            }
        } catch (error) {
            console.warn("Error tras divulgación de ubicación:", error);
        }
    };

    const rechazarDivulgacion = () => setMostrarDivulgacion(false);

    return { mostrarDivulgacion, aceptarDivulgacion, rechazarDivulgacion };
}
