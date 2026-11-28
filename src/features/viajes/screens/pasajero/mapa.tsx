
import { CabeceraPasajero } from "@/features/pasajeros/components/CabeceraPasajero";
import { MapaBase } from "@/features/viajes/components/MapaBase";
import { TarjetaRutaYEstadoMapa } from "@/features/viajes/components/TarjetaRutaYEstadoMapa";
import { SeccionServiciosYDestinosMapa, type DestinoFrecuenteItem } from "@/features/viajes/components/SeccionServiciosYDestinosMapa";
import { BotonPrincipal } from "@/shared/components/ui/BotonPrincipal";
import {
  CENTRO_BAGUA,
  ORIGEN_EJEMPLO,
} from "@/features/viajes/constants/pasajero";
import { useViajeStore, type TipoServicio } from "@/features/viajes/store/viajeStore";
import { useNotificaciones } from "@/features/notificaciones/hooks/useNotificaciones";
import { useNombrePasajero } from "@/features/pasajeros/hooks/use-nombre-pasajero";
import { usePerfilPasajero } from "@/features/pasajeros/hooks/use-perfil-pasajero";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { viajeService } from "@/features/viajes/services/viajeService";
import { styles } from "./mapa.styles";

export default function PantallaMapa() {
  const { colores } = useAltokkeTheme();
  const { userId } = useAuth();
  const { hayNoLeidas } = useNotificaciones();
  const nombre = useNombrePasajero();
  const { perfil } = usePerfilPasajero();

  const tipoServicio = useViajeStore((s) => s.tipoServicio);
  const setTipoServicio = useViajeStore((s) => s.setTipoServicio);
  const origen = useViajeStore((s) => s.origen);
  const destino = useViajeStore((s) => s.destino);
  const ubicacionActual = useViajeStore((s) => s.ubicacionActual);
  const errorUbicacion = useViajeStore((s) => s.errorUbicacion);
  
  const setDestino = useViajeStore((s) => s.setDestino);
  const setOrigen = useViajeStore((s) => s.setOrigen);
  const setMetodoPago = useViajeStore((s) => s.setMetodoPago);

  const viajeActivoId = useViajeStore((s) => s.viajeActivoId);
  const setViajeActivoId = useViajeStore((s) => s.setViajeActivoId);
  const verificandoViajeActivo = useViajeStore((s) => s.verificandoViajeActivo);

  const [abriendoViaje, setAbriendoViaje] = useState(false);

  const hayViajeActivo = Boolean(viajeActivoId);
  const origenConfirmado = origen.id !== ORIGEN_EJEMPLO.id;
  const bloqueandoSolicitud =
    verificandoViajeActivo || abriendoViaje;

  const direccionOrigen = origenConfirmado
    ? origen.detalle || origen.nombre
    : ubicacionActual
      ? "Ubicación GPS disponible"
      : "Selecciona tu punto de recojo";

  const continuarViaje = async () => {
    if (!userId || !viajeActivoId || abriendoViaje || verificandoViajeActivo) {
      return;
    }

    setAbriendoViaje(true);

    try {
      const viaje = await viajeService.obtenerViajeActivoPasajero(userId);

      if (!viaje) {
        setViajeActivoId(null);

        Alert.alert(
          "No tienes viajes activos",
          "Tu solicitud anterior ya no está activa."
        );
        return;
      }

      const {
        origen_lat,
        origen_lng,
        destino_lat,
        destino_lng,
      } = viaje;

      const coordenadasValidas =
        typeof origen_lat === "number" &&
        Number.isFinite(origen_lat) &&
        Math.abs(origen_lat) <= 90 &&
        typeof origen_lng === "number" &&
        Number.isFinite(origen_lng) &&
        Math.abs(origen_lng) <= 180 &&
        typeof destino_lat === "number" &&
        Number.isFinite(destino_lat) &&
        Math.abs(destino_lat) <= 90 &&
        typeof destino_lng === "number" &&
        Number.isFinite(destino_lng) &&
        Math.abs(destino_lng) <= 180;

      if (!coordenadasValidas) {
        Alert.alert(
          "No se pudo recuperar el viaje",
          "El viaje existe, pero sus coordenadas no son válidas."
        );
        return;
      }

      setOrigen({
        id: `origen-viaje-${viaje.id}`,
        nombre: viaje.origen_texto ?? "Origen registrado",
        detalle: viaje.origen_texto ?? "",
        coordenadas: {
          latitude: origen_lat,
          longitude: origen_lng,
        },
      });

      setDestino({
        id: `destino-viaje-${viaje.id}`,
        nombre: viaje.destino_texto ?? "Destino registrado",
        detalle: viaje.destino_texto ?? "",
        coordenadas: {
          latitude: destino_lat,
          longitude: destino_lng,
        },
      });

      if (
        viaje.metodo_pago === "efectivo" ||
        viaje.metodo_pago === "yape" ||
        viaje.metodo_pago === "plin"
      ) {
        setMetodoPago(viaje.metodo_pago);
      }

      setViajeActivoId(viaje.id);

      // Navegar según el estado real registrado en Supabase.
      if (viaje.estado === "buscando") {
        router.push("/buscando-conductor");
      } else {
        router.push("/viaje-activo");
      }

    } catch (error) {
      console.warn("Error al recuperar el viaje:", error);

      Alert.alert(
        "No se pudo recuperar tu viaje",
        "Verifica tu conexión a internet e inténtalo nuevamente."
      );
    } finally {
      setAbriendoViaje(false);
    }
  };

  const destinosFrecuentes = useMemo<DestinoFrecuenteItem[]>(() => {
    const guardadas = perfil?.preferencias?.direcciones || [];

    const direccionesValidas = guardadas.filter((d) => {
      const coordenadas = d.coordenadas;

      return (
        coordenadas != null &&
        typeof coordenadas.latitude === "number" &&
        typeof coordenadas.longitude === "number" &&
        Number.isFinite(coordenadas.latitude) &&
        Number.isFinite(coordenadas.longitude) &&
        Math.abs(coordenadas.latitude) <= 90 &&
        Math.abs(coordenadas.longitude) <= 180
      );
    });

    if (direccionesValidas.length > 0) {
      return direccionesValidas.slice(0, 3).map((d) => ({
        nombre: d.nombre,
        detalle: d.direccion,
        icono: (
          (d.icono || "location").replace("-outline", "")
        ) as keyof typeof Ionicons.glyphMap,
        coordenadas: d.coordenadas!,
        esGuardado: true,
      }));
    }
    
    return [
      { nombre: "Casa", detalle: "Toca para agregar", icono: "home" as const, coordenadas: null, esGuardado: false },
      { nombre: "Trabajo", detalle: "Toca para agregar", icono: "briefcase" as const, coordenadas: null, esGuardado: false },
      { nombre: "Universidad", detalle: "Toca para agregar", icono: "school" as const, coordenadas: null, esGuardado: false },
    ];
  }, [perfil]);

  const irADestino = () => {
    if (hayViajeActivo) {
      void continuarViaje();
      return;
    }

    if (bloqueandoSolicitud) return;

    router.push("/destino");
  };

  const seleccionarServicio = (servicio: TipoServicio) => {
    if (hayViajeActivo || bloqueandoSolicitud) return;

    if (servicio === "reserva") {
      Alert.alert(
        "Servicio temporalmente no disponible",
        "Por ahora puedes solicitar viajes inmediatos en modalidad Normal o Express."
      );
      return;
    }

    setTipoServicio(servicio);
  };

  const seleccionarDestinoFrecuente = (item: (typeof destinosFrecuentes)[number]) => {
    if (hayViajeActivo) {
      void continuarViaje();
      return;
    }

    if (bloqueandoSolicitud) return;

    if (!item.esGuardado || !item.coordenadas) {
      router.push("/cuenta/direcciones");
      return;
    }

    setDestino({
      id: `frecuente-${item.nombre}`,
      nombre: item.nombre,
      detalle: item.detalle,
      coordenadas: item.coordenadas,
    });

    router.push("/confirmar-viaje");
  };

  const solicitarMototaxi = () => {
    if (bloqueandoSolicitud) return;

    if (hayViajeActivo) {
      void continuarViaje();
      return;
    }

    if (tipoServicio === "reserva") {
      Alert.alert(
        "Servicio no disponible",
        "Selecciona Normal o Express para solicitar un mototaxi."
      );
      return;
    }

    router.push(destino ? "/confirmar-viaje" : "/destino");
  };

  return (
    <View style={[styles.pantalla, { backgroundColor: colores.fondo }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.contenido}
      >
        {/* Cabecera */}
        <CabeceraPasajero
          titulo={nombre ? `Hola, ${nombre} !` : "Hola !"}
          subtitulo="¿A dónde te llevamos hoy?"
          paddingInferior={12}
          hayNotificaciones={hayNoLeidas}
        />

        <TarjetaRutaYEstadoMapa
          colores={colores}
          direccionOrigen={direccionOrigen}
          destinoNombre={destino?.nombre}
          hayDestino={Boolean(destino)}
          hayViajeActivo={hayViajeActivo}
          bloqueandoSolicitud={bloqueandoSolicitud}
          errorUbicacion={errorUbicacion}
          origenConfirmado={origenConfirmado}
          verificandoViajeActivo={verificandoViajeActivo}
          viajeActivoId={viajeActivoId}
          abriendoViaje={abriendoViaje}
          onIrADestino={irADestino}
          onLimpiarDestino={() => setDestino(null)}
          onContinuarViaje={() => void continuarViaje()}
        />

        {/* Mapa */}
        <View style={styles.seccionMapa}>
          <MapaBase
            centro={
              ubicacionActual ??
              (origenConfirmado
                ? origen.coordenadas
                : CENTRO_BAGUA)
            }
            origen={
              origenConfirmado
                ? origen.coordenadas
                : undefined
            }
            ubicacionActual={ubicacionActual ?? undefined}
            destino={destino?.coordenadas}
            conductores={[]}
            style={styles.mapa}
          />
        </View>

        <SeccionServiciosYDestinosMapa
          colores={colores}
          tipoServicio={tipoServicio}
          hayViajeActivo={hayViajeActivo}
          bloqueandoSolicitud={bloqueandoSolicitud}
          destinosFrecuentes={destinosFrecuentes}
          onSeleccionarServicio={seleccionarServicio}
          onSeleccionarDestino={seleccionarDestinoFrecuente}
        />

          {/* Mensaje de seguridad */}
          <View style={styles.seguridad}>
            <View
              style={[
                styles.seguridadIcono,
                { backgroundColor: colores.campo },
              ]}
            >
              <Ionicons
                name="shield-checkmark-outline"
                size={23}
                color={colores.exitoTexto}
              />
            </View>

            <View style={styles.seguridadTextos}>
              <Text
                style={[
                  styles.seguridadTitulo,
                  { color: colores.texto },
                ]}
              >
                Viaja con tranquilidad
              </Text>

              <Text
                style={[
                  styles.seguridadDetalle,
                  { color: colores.secundario },
                ]}
              >
                Revisa los datos de tu conductor antes de viajar.
              </Text>
            </View>
          </View>

          {/* Acción principal */}
          <BotonPrincipal
            titulo={
              verificandoViajeActivo
                ? "Verificando viajes..."
                : hayViajeActivo
                  ? "Continuar mi viaje"
                  : "Solicitar mototaxi"
            }
            onPress={solicitarMototaxi}
            cargando={
              verificandoViajeActivo || abriendoViaje
            }
            disabled={bloqueandoSolicitud}
            mostrarIcono={!bloqueandoSolicitud}
            icono="arrow-forward"
            estilo={styles.botonSolicitar}
          />
      </ScrollView>
    </View>
  );
}
