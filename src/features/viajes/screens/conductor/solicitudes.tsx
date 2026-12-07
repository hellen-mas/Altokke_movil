import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { usePerfilConductor } from "@/features/conductores/hooks/use-perfil-conductor";
import { useViajeConductor } from "@/features/conductores/hooks/use-viaje-conductor";
import { useTemaConductor } from "@/features/conductores/theme/temaConductor";
import { RADIO_SOLICITUDES_CERCANAS_KM } from "@/features/notificaciones/hooks/useAlertaConductor";
import { crearEstilos } from "./solicitudes.styles";
import {
  useSolicitudesConductor,
} from "@/features/viajes/hooks/use-solicitudes-conductor";
import { TarjetaSolicitudViaje } from "@/features/viajes/components/TarjetaSolicitudViaje";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

export default function SolicitudesConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const {
    solicitudes,
    cargando,
    errorCarga,
    errorAccion,
    filtradoPorDistancia,
    aceptarSolicitud,
    rechazarSolicitud,
    aceptandoId,
    recargar,
  } = useSolicitudesConductor();
  const { perfil, cargando: cargandoPerfil, error: errorPerfil } = usePerfilConductor();
  const { estado: estadoViaje } = useViajeConductor();

  // Solo se puede aceptar u ofertar estando conectado y sin otra carrera
  const ocupado = estadoViaje === "activo";
  const enPausa = !perfil.enLinea && !errorPerfil;
  const alcance = filtradoPorDistancia
    ? `Entre las 10 solicitudes más recientes, a menos de ${RADIO_SOLICITUDES_CERCANAS_KM} km de ti.`
    : "Sin tu ubicación: se muestran las 10 solicitudes más recientes.";

  const handleAceptar = async (viajeId: string) => {
    try {
      const ok = await aceptarSolicitud(viajeId);
      if (ok) {
        router.push({ pathname: "/conductor/viaje-activo", params: { panel: "viaje" } });
      }
    } catch (err) {
      const mensaje =
        err instanceof Error ? err.message : "No se pudo aceptar la solicitud.";
      Alert.alert("Aviso", mensaje);
    }
  };

  // Conexión con componente oficial TarjetaSolicitudViaje (soporte para contraofertas y aceptación real)
  const tarjetasSolicitud = solicitudes.map((solicitud) => (
    <TarjetaSolicitudViaje
      key={solicitud.id}
      solicitud={solicitud}
      onAceptar={handleAceptar}
      onRechazar={rechazarSolicitud}
      aceptando={aceptandoId === solicitud.id}
      bloqueada={aceptandoId !== null}
    />
  ));

  return (
    <View style={styles.safeArea}>
      <CabeceraConductor
        titulo="Solicitudes"
        mostrarAtras={false}
        compacta
      />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {errorAccion ? (
          <Pressable onPress={() => void recargar()} accessibilityRole="button">
            <Text style={styles.errorDescripcion}>{errorAccion} Toca para cerrar.</Text>
          </Pressable>
        ) : null}

        {cargando || (cargandoPerfil && !perfil.enLinea) ? (
          <View style={styles.centroVacio}>
            <ActivityIndicator size="large" color={c.primario} />
            <Text style={styles.textoCargando}>
              Buscando solicitudes cercanas...
            </Text>
          </View>
        ) : ocupado ? (
          <View style={styles.centroVacio}>
            <Ionicons name="car-outline" size={28} color={c.primario} />
            <Text style={styles.vacioTitulo}>Tienes un viaje en curso</Text>
            <Text style={styles.vacioDescripcion}>
              Termínalo para aceptar nuevas solicitudes.
            </Text>
            <Pressable
              style={styles.botonActualizar}
              onPress={() => router.push({ pathname: "/conductor/viaje-activo", params: { panel: "viaje" } })}
            >
              <Ionicons name="navigate-outline" size={18} color={c.primario} />
              <Text style={styles.botonActualizarTexto}>Continuar viaje</Text>
            </Pressable>
          </View>
        ) : enPausa ? (
          <View style={styles.centroVacio}>
            <Ionicons name="moon-outline" size={28} color={c.primario} />
            <Text style={styles.vacioTitulo}>Estás en pausa</Text>
            <Text style={styles.vacioDescripcion}>
              Conéctate desde Inicio para ver y aceptar solicitudes.
            </Text>
            <Pressable
              style={styles.botonActualizar}
              onPress={() => router.push("/conductor/inicio")}
            >
              <Ionicons name="home-outline" size={18} color={c.primario} />
              <Text style={styles.botonActualizarTexto}>Ir a Inicio</Text>
            </Pressable>
          </View>
        ) : errorCarga && solicitudes.length === 0 ? (
          <View style={styles.centroVacio}>
            <Ionicons name="alert-circle-outline" size={48} color={c.error} />
            <Text style={styles.errorTitulo}>Problema de conexión</Text>
            <Text style={styles.errorDescripcion}>{errorCarga}</Text>
            <Pressable
              style={styles.botonReintentar}
              onPress={() => void recargar()}
            >
              <Text style={styles.botonReintentarTexto}>Actualizar</Text>
            </Pressable>
          </View>
        ) : solicitudes.length === 0 ? (
          <View style={styles.centroVacio}>
            <Ionicons name="navigate-outline" size={28} color={c.primario} />
            <Text style={styles.vacioTitulo}>Sin solicitudes pendientes</Text>
            <Text style={styles.vacioDescripcion}>
              Te avisaremos en cuanto un pasajero solicite un mototaxi cerca de
              tu ubicación.
            </Text>
            <Text style={styles.vacioDescripcion}>{alcance}</Text>
            <Pressable
              style={styles.botonActualizar}
              onPress={() => void recargar()}
            >
              <Ionicons name="refresh-outline" size={18} color={c.primario} />
              <Text style={styles.botonActualizarTexto}>Comprobar ahora</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={styles.vacioDescripcion}>{alcance}</Text>
            {tarjetasSolicitud}
          </>
        )}
      </ScrollView>
    </View>
  );
}
