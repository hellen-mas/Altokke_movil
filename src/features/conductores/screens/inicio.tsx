import { AvatarPerfil } from "@/shared/components/ui/AvatarPerfil";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { AccesosRapidosConductor } from "@/features/conductores/components/AccesosRapidosConductor";
import { usePerfilConductor } from "@/features/conductores/hooks/use-perfil-conductor";
import { useViajeConductor } from "@/features/conductores/hooks/use-viaje-conductor";
import { conductorService } from "@/features/conductores/services/conductorService";
import { detenerRastreoSegundoPlano } from "@/features/conductores/services/rastreoGpsConductor";
import { useTemaConductor } from "@/features/conductores/theme/temaConductor";
import { crearEstilos } from "./inicio.styles";
import { formatearSoles } from "@/shared/utils/formato";
import * as Location from "expo-location";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

/** Devuelve por qué no se puede conectar, o null si el GPS y el permiso están listos. */
async function revisarUbicacion(): Promise<string | null> {
  if (!(await Location.hasServicesEnabledAsync())) {
    return "El GPS está apagado. Actívalo para recibir viajes.";
  }
  let permiso = await Location.getForegroundPermissionsAsync();
  if (!permiso.granted) permiso = await Location.requestForegroundPermissionsAsync();
  return permiso.granted ? null : "Falta el permiso de ubicación para recibir viajes.";
}

export default function InicioConductorScreen() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const { perfil, actualizarPerfil } = usePerfilConductor();

  const [resumen, setResumen] = useState<{
    viajesCompletadosHoy: number;
    totalHoy: number;
  } | null>(null);
  const [actualizandoEstado, setActualizandoEstado] = useState(false);
  const { estado: estadoViaje, cobroPendiente, recargar: recargarViaje } = useViajeConductor();
  const tieneViajeActivo = estadoViaje === "activo";
  const verificandoViaje = estadoViaje === "cargando";
  const errorVerificandoViaje = estadoViaje === "error";

  useFocusEffect(
    useCallback(() => {
      void recargarViaje();
    }, [recargarViaje]),
  );

  useEffect(() => {
    let activo = true;
    if (!perfil.id || perfil.id === "conductor-local") {
      return () => {
        activo = false;
      };
    }
    conductorService
      .obtenerResumenGanancias(perfil.id)
      .then((resultado) => {
        if (!activo) return;
        setResumen({
          viajesCompletadosHoy: resultado.viajesCompletadosHoy,
          totalHoy: resultado.totalHoy,
        });
      })
      .catch((error) => console.error("Error obteniendo resumen:", error));
    return () => {
      activo = false;
    };
  }, [perfil.id]);

  // Telemetría GPS continua mientras el conductor está en línea (para que los pasajeros vean mototaxis reales en el mapa)
  useEffect(() => {
    if (!perfil.id || perfil.id === "conductor-local" || !perfil.enLinea || tieneViajeActivo) {
      return;
    }

    let activo = true;
    let subscripcion: Location.LocationSubscription | null = null;

    const iniciarTransmisionGps = async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (!activo || status !== Location.PermissionStatus.GRANTED) return;

        const sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 8000,
            distanceInterval: 10,
          },
          (loc) => {
            if (!activo) return;
            void conductorService.actualizarUbicacion(
              perfil.id,
              loc.coords.latitude,
              loc.coords.longitude
            );
          }
        );

        if (activo) {
          subscripcion = sub;
        } else {
          sub.remove();
        }
      } catch (err) {
        console.warn("Aviso en el GPS del conductor:", err);
      }
    };

    void iniciarTransmisionGps();

    return () => {
      activo = false;
      if (subscripcion) {
        subscripcion.remove();
      }
    };
  }, [perfil.id, perfil.enLinea, tieneViajeActivo]);

  const cambiarDisponibilidad = async () => {
    if (actualizandoEstado) return;
    if (!perfil.id || perfil.id === "conductor-local") {
      Alert.alert(
        "Perfil no disponible",
        "No se pudo identificar tu cuenta de conductor.",
      );
      return;
    }
    if (verificandoViaje || errorVerificandoViaje) {
      Alert.alert(
        "No se pudo verificar",
        "Comprueba tu conexión e inténtalo nuevamente.",
      );
      return;
    }
    if (tieneViajeActivo) {
      Alert.alert(
        "Viaje en curso",
        "Debes finalizar tu carrera antes de desconectarte.",
      );
      return;
    }
    const nuevoEstado = !perfil.enLinea;
    setActualizandoEstado(true);
    try {
      // Para conectarse se exige GPS; para desconectarse no se bloquea nada
      if (nuevoEstado) {
        const impedimento = await revisarUbicacion();
        if (impedimento) {
          Alert.alert("No puedes conectarte", impedimento, [
            { text: "Cancelar", style: "cancel" },
            { text: "Abrir ajustes", onPress: () => void Linking.openSettings() },
          ]);
          return;
        }
      }
      await actualizarPerfil({ enLinea: nuevoEstado });
      if (!nuevoEstado) {
        await detenerRastreoSegundoPlano();
      }
    } catch (error) {
      console.error("Error actualizando disponibilidad:", error);
      Alert.alert(
        "No se pudo actualizar",
        "Comprueba tu conexión e inténtalo nuevamente.",
      );
    } finally {
      setActualizandoEstado(false);
    }
  };

  const estadoDisponibilidad = verificandoViaje
    ? "verificando"
    : errorVerificandoViaje
      ? "error"
      : tieneViajeActivo
        ? "en_viaje"
        : perfil.enLinea
          ? "disponible"
          : "desconectado";

  const primerNombre = perfil.nombre ? perfil.nombre.split(" ")[0] : "Conductor";

  return (
    <View style={styles.safeArea}>
      <CabeceraConductor
        titulo={`Hola, ${primerNombre}`}
        mostrarAtras={false}
        compacta
      >
        <View style={styles.identidad}>
          <AvatarPerfil nombre={perfil.nombre} uri={perfil.foto} tamano={40} />
          <View style={{ flex: 1 }}>
            <Text style={styles.seccionTitulo} numberOfLines={1}>{perfil.nombre}</Text>
            <Text style={styles.disponibilidadDescripcion}>{perfil.estado}</Text>
          </View>
        </View>
      </CabeceraConductor>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.disponibilidad,
            estadoDisponibilidad === "en_viaje"
              ? styles.disponibilidadViaje
              : estadoDisponibilidad === "disponible"
                ? styles.disponibilidadActiva
                : styles.disponibilidadPausa,
          ]}
        >
          <View style={styles.disponibilidadCabecera}>
            <View
              style={[
                styles.disponibilidadIcono,
                estadoDisponibilidad === "disponible" ||
                estadoDisponibilidad === "en_viaje"
                  ? styles.disponibilidadIconoActivo
                  : styles.disponibilidadIconoPausa,
              ]}
            >
              <Ionicons
                name={
                  estadoDisponibilidad === "en_viaje"
                    ? "car-outline"
                    : estadoDisponibilidad === "disponible"
                      ? "radio"
                      : "moon-outline"
                }
                size={23}
                color={
                  estadoDisponibilidad === "disponible" ||
                  estadoDisponibilidad === "en_viaje"
                    ? "#FFFFFF"
                    : c.textoSec
                }
              />
            </View>

            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.disponibilidadTitulo}>
                {estadoDisponibilidad === "verificando"
                  ? "Comprobando..."
                  : estadoDisponibilidad === "en_viaje"
                    ? "En carrera activa"
                    : estadoDisponibilidad === "disponible"
                      ? "Estás disponible"
                      : estadoDisponibilidad === "error"
                        ? "Sin conexión"
                        : "Estás en pausa"}
              </Text>
              <Text style={styles.disponibilidadDescripcion}>
                {estadoDisponibilidad === "en_viaje"
                  ? "Tienes un viaje en curso con un pasajero."
                  : estadoDisponibilidad === "disponible"
                    ? "Recibirás solicitudes de pasajeros cercanos."
                    : estadoDisponibilidad === "error"
                      ? "Revisa tu conexión a internet para continuar."
                      : "Conéctate para empezar a recibir viajes."}
              </Text>
            </View>
          </View>

          {estadoDisponibilidad === "en_viaje" ? (
            <Pressable
              style={[styles.disponibilidadBoton, styles.botonConectarse]}
              onPress={() => router.push({ pathname: "/conductor/viaje-activo", params: { panel: "viaje" } })}
            >
              <Ionicons name="navigate-outline" size={19} color="#FFFFFF" />
              <Text
                style={[
                  styles.disponibilidadBotonTexto,
                  styles.textoBotonConectarse,
                ]}
              >
                Continuar viaje en curso
              </Text>
            </Pressable>
          ) : estadoDisponibilidad === "error" ? (
            <Pressable
              style={[styles.disponibilidadBoton, styles.botonConectarse]}
              onPress={() => void recargarViaje()}
            >
              <Ionicons name="refresh-outline" size={19} color="#FFFFFF" />
              <Text
                style={[
                  styles.disponibilidadBotonTexto,
                  styles.textoBotonConectarse,
                ]}
              >
                Reintentar
              </Text>
            </Pressable>
          ) : estadoDisponibilidad === "disponible" ||
            estadoDisponibilidad === "desconectado" ? (
            <Pressable
              style={[
                styles.disponibilidadBoton,
                perfil.enLinea ? styles.botonPausar : styles.botonConectarse,
                actualizandoEstado && styles.botonDeshabilitado,
              ]}
              onPress={cambiarDisponibilidad}
              disabled={actualizandoEstado}
              accessibilityRole="button"
            >
              {actualizandoEstado ? (
                <ActivityIndicator
                  size="small"
                  color={perfil.enLinea ? c.error : "#FFFFFF"}
                />
              ) : (
                <>
                  <Ionicons
                    name={perfil.enLinea ? "power-outline" : "radio-outline"}
                    size={19}
                    color={perfil.enLinea ? c.error : "#FFFFFF"}
                  />
                  <Text
                    style={[
                      styles.disponibilidadBotonTexto,
                      perfil.enLinea
                        ? styles.textoBotonPausar
                        : styles.textoBotonConectarse,
                    ]}
                  >
                    {perfil.enLinea ? "Desconectarme" : "Conectarme"}
                  </Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>

        {cobroPendiente ? (
          <Pressable
            style={styles.filaVehiculo}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/conductor/viaje-activo", params: { panel: "cobro" } })}
          >
            <Ionicons name="cash-outline" size={22} color={c.primario} />
            <View style={{ flex: 1 }}>
              <Text style={styles.seccionTitulo}>Cobro pendiente</Text>
              <Text style={styles.disponibilidadDescripcion}>
                {formatearSoles(Number(cobroPendiente.tarifa_final ?? cobroPendiente.tarifa_estimada))} · Toca para confirmarlo
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
          </Pressable>
        ) : null}

        <View style={styles.seccionEncabezado}>
          <Text style={styles.seccionTitulo}>Actividad de hoy</Text>
        </View>

        <View style={styles.metricas}>
          <View style={styles.metrica}>
            <Text style={styles.metricaValor}>
              {resumen?.viajesCompletadosHoy ?? "—"}
            </Text>
            <Text style={styles.metricaEtiqueta}>Viajes</Text>
          </View>
          <Pressable style={styles.metrica} accessibilityRole="button" onPress={() => router.push("/conductor/ganancias")}>
            <Text style={styles.metricaValor}>
              {resumen ? `S/ ${resumen.totalHoy.toFixed(2)}` : "—"}
            </Text>
            <Text style={styles.metricaEtiqueta}>Ganancias</Text>
          </Pressable>
          <View style={styles.metrica}>
            <Text style={styles.metricaValor}>
              {perfil.viajes > 0 ? perfil.calificacion.toFixed(1) : "—"}
            </Text>
            <Text style={styles.metricaEtiqueta}>Calificación</Text>
          </View>
        </View>

        <AccesosRapidosConductor />

        <Pressable
          style={styles.filaVehiculo}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: "/conductor/cuenta/vehiculo", params: { origen: "inicio" } }, { withAnchor: true })}
        >
          <Ionicons name="car-outline" size={22} color={c.primario} />
          <View style={{ flex: 1 }}>
            <Text style={styles.seccionTitulo}>Tu vehículo</Text>
            <Text style={styles.disponibilidadDescripcion}>
              {perfil.vehiculo.placa && perfil.vehiculo.placa !== "—"
                ? [perfil.vehiculo.marca, perfil.vehiculo.modelo, perfil.vehiculo.placa]
                    .filter((valor) => valor && valor !== "—").join(" · ")
                : "Sin datos registrados"}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
        </Pressable>
      </ScrollView>
    </View>
  );
}
