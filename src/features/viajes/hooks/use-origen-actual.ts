import * as Location from "expo-location";
import { useIsFocused } from "@react-navigation/native";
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
    const enfocada = useIsFocused();
    const setOrigen = useViajeStore((s) => s.setOrigen);
    const versionCuenta = useViajeStore((s) => s.versionCuenta);
    const puedeBuscarOrigen = useViajeStore((s) => s.recuperacion === "ausente" && Boolean(s.usuarioId));
    const [avisoCuenta, setAvisoCuenta] = useState<number | null>(null);
    const revision = useRef(0);

    const vigente = useCallback((turno: number) => {
        const actual = useViajeStore.getState();
        return revision.current === turno && actual.versionCuenta === versionCuenta &&
            actual.recuperacion === "ausente";
    }, [versionCuenta]);

    const obtenerUbicacion = useCallback(async (turno: number) => {
        try {
            const ubicacion = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.Balanced,
            });
            if (!vigente(turno)) return;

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
                if (!vigente(turno)) return;

                setOrigen((anterior) =>
                    anterior.coordenadas === coordenadas ? {
                        ...anterior,
                        nombre: dir.nombreLegible,
                        detalle: dir.ciudad || dir.barrio,
                    }
                    : anterior
                );
            } catch {
                if (!vigente(turno)) return;
                setOrigen((anterior) =>
                    anterior.coordenadas === coordenadas ? {
                        ...anterior, detalle: "Coordenadas GPS obtenidas"
                    }
                    : anterior
                );
            }
        } catch (error) {
            console.warn("No se pudo obtener la ubicación GPS:", error);
        }
    }, [setOrigen, vigente]);

    useEffect(() => {
        if (!enfocada || !puedeBuscarOrigen) return;
        // Solo se calcula si todavía no hay un origen real elegido.
        if (useViajeStore.getState().origen.id !== ORIGEN_EJEMPLO.id) return;
        const turno = ++revision.current;

        const verificarPermiso = async () => {
            try {
                const { status } = await Location.getForegroundPermissionsAsync();
                if (!vigente(turno)) return;

                if (status === "granted") {
                    await obtenerUbicacion(turno);
                } else {
                    setAvisoCuenta(versionCuenta);
                }
            } catch (error) {
                console.warn("Error al comprobar permisos de ubicación:", error);
            }
        };

        void verificarPermiso();

        return () => {
            revision.current = turno + 1;
        };
    }, [enfocada, puedeBuscarOrigen, obtenerUbicacion, vigente, versionCuenta]);

    // El pasajero aceptó el aviso: ahora sí se pide el permiso del sistema
    const aceptarDivulgacion = async () => {
        const turno = revision.current;
        if (!enfocada || !vigente(turno)) return;
        setAvisoCuenta(null);
        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status === "granted") {
                if (vigente(turno)) await obtenerUbicacion(turno);
            }
        } catch (error) {
            console.warn("Error tras divulgación de ubicación:", error);
        }
    };

    const rechazarDivulgacion = () => setAvisoCuenta(null);

    const mostrarDivulgacion = enfocada && puedeBuscarOrigen && avisoCuenta === versionCuenta;
    return { mostrarDivulgacion, aceptarDivulgacion, rechazarDivulgacion };
}
