import { Linking } from "react-native";
import { useSeguimientoViaje } from "../context/ViajeContext";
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
    const { appActiva } = useSeguimientoViaje();
    const [intento, setIntento] = useState(0);
    const [fallo, setFallo] = useState<{ cuenta: number; mensaje: string } | null>(null);
    const [ajustes, setAjustes] = useState(false);
    const [rechazo, setRechazo] = useState<{ cuenta: number; intento: number } | null>(null);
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
            setFallo(null);
            setAjustes(false);
            if (!await Location.hasServicesEnabledAsync()) {
                if (vigente(turno)) setFallo({ cuenta: versionCuenta, mensaje: "Activa la ubicación o elige el punto en el mapa." });
                return;
            }
            if (!vigente(turno)) return;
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
        } catch {
            if (vigente(turno)) setFallo({ cuenta: versionCuenta, mensaje: "No pudimos obtener tu ubicación. También puedes elegir el punto en el mapa." });
        }
    }, [setOrigen, vigente, versionCuenta]);

    useEffect(() => {
        if (!enfocada || !appActiva || !puedeBuscarOrigen) return;
        // Solo se calcula si todavía no hay un origen real elegido.
        if (useViajeStore.getState().origen.id !== ORIGEN_EJEMPLO.id) return;
        const turno = ++revision.current;

        const verificarPermiso = async () => {
            try {
                const { status, canAskAgain } = await Location.getForegroundPermissionsAsync();
                if (!vigente(turno)) return;

                if (status === "granted") {
                    await obtenerUbicacion(turno);
                } else if (canAskAgain) {
                    if (rechazo?.cuenta !== versionCuenta || rechazo.intento !== intento) setAvisoCuenta(versionCuenta);
                } else {
                    setAjustes(true);
                    setFallo({ cuenta: versionCuenta, mensaje: "Permite la ubicación en Ajustes o selecciona el punto manualmente." });
                }
            } catch {
                if (vigente(turno)) setFallo({ cuenta: versionCuenta, mensaje: "No pudimos comprobar el permiso de ubicación." });
            }
        };

        void verificarPermiso();

        return () => {
            revision.current = turno + 1;
        };
    }, [enfocada, appActiva, puedeBuscarOrigen, obtenerUbicacion, vigente, versionCuenta, intento, rechazo]);

    // El pasajero aceptó el aviso: ahora sí se pide el permiso del sistema
    const aceptarDivulgacion = async () => {
        const turno = revision.current;
        if (!enfocada || !vigente(turno)) return;
        setAvisoCuenta(null);
        try {
            const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
            if (!vigente(turno)) return;
            setAjustes(!canAskAgain && status !== "granted");
            if (status === "granted") {
                await obtenerUbicacion(turno);
            } else {
                setFallo({ cuenta: versionCuenta, mensaje: "Elige el punto en el mapa o vuelve a autorizar la ubicación." });
            }
        } catch {
            if (vigente(turno)) setFallo({ cuenta: versionCuenta, mensaje: "No pudimos solicitar el permiso de ubicación." });
        }
    };

    const rechazarDivulgacion = () => {
        setAvisoCuenta(null);
        setRechazo({ cuenta: versionCuenta, intento });
        setFallo({ cuenta: versionCuenta, mensaje: "Puedes seleccionar el punto de recojo en el mapa." });
    };

    const mostrarDivulgacion = enfocada && puedeBuscarOrigen && avisoCuenta === versionCuenta;
    const errorGps = puedeBuscarOrigen && fallo?.cuenta === versionCuenta ? fallo.mensaje : null;
    const reintentarGps = () => {
        if (ajustes) void Linking.openSettings().catch(() => setIntento((n) => n + 1));
        else setIntento((n) => n + 1);
    };
    return { mostrarDivulgacion, aceptarDivulgacion, rechazarDivulgacion, errorGps, reintentarGps };
}
