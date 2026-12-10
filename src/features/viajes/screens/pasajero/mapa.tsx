
import { CabeceraPasajero } from "@/features/pasajeros/components/CabeceraPasajero";
import { MapaBase } from "@/features/viajes/components/MapaBase";
import { TarjetaRutaYEstadoMapa } from "@/features/viajes/components/TarjetaRutaYEstadoMapa";
import {
  MAX_DESTINOS_FRECUENTES,
  SeccionDestinosFrecuentesMapa,
  type DestinoFrecuenteItem,
} from "@/features/viajes/components/SeccionDestinosFrecuentesMapa";
import { BotonPrincipal } from "@/shared/components/ui/BotonPrincipal";
import { ModalDivulgacionUbicacion } from "@/shared/components/ui/ModalDivulgacionUbicacion";
import {
  CENTRO_BAGUA,
  ORIGEN_EJEMPLO,
} from "@/features/viajes/constants/pasajero";
import { useOrigenActual } from "@/features/viajes/hooks/use-origen-actual";
import { useViajeStore } from "@/features/viajes/store/viajeStore";
import { useSeguimientoViaje } from "@/features/viajes/context/ViajeContext";
import { obtenerLugaresViaje } from "@/features/viajes/utils/viajePasajero";
import { useNotificaciones } from "@/features/notificaciones/hooks/useNotificaciones";
import { useNombrePasajero } from "@/features/pasajeros/hooks/use-nombre-pasajero";
import { usePerfilPasajero } from "@/features/pasajeros/hooks/use-perfil-pasajero";
import { pasajeroService } from "@/features/pasajeros/services/pasajeroService";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { styles } from "./mapa.styles";

export default function PantallaMapa() {
  const { colores } = useAltokkeTheme();
  const { userId } = useAuth();
  const { hayNoLeidas } = useNotificaciones();
  const nombre = useNombrePasajero();
  const { perfil, recargar } = usePerfilPasajero();
  const { mostrarDivulgacion, aceptarDivulgacion, rechazarDivulgacion, errorGps, reintentarGps } =
    useOrigenActual();

  const tipoServicio = useViajeStore((s) => s.tipoServicio);
  const origenBorrador = useViajeStore((s) => s.origen);
  const destinoBorrador = useViajeStore((s) => s.destino);
  const ubicacionActual = useViajeStore((s) => s.ubicacionActual);
  const errorUbicacion = useViajeStore((s) => s.errorUbicacion);

  const setDestino = useViajeStore((s) => s.setDestino);
  const viajeActivo = useViajeStore((s) => s.viajeActivo);
  const recuperacion = useViajeStore((s) => s.recuperacion);
  const errorRecuperacion = useViajeStore((s) => s.errorRecuperacion);
  const reintentar = useViajeStore((s) => s.recuperarViajeActivo);
  const { abrirViaje } = useSeguimientoViaje();
  const viajeActivoId = viajeActivo?.id ?? null;
  const verificandoViajeActivo = recuperacion === "verificando";
  const hayViajeActivo = Boolean(viajeActivo);
  const lugares = viajeActivo ? obtenerLugaresViaje(viajeActivo) : null;
  const origen = hayViajeActivo ? lugares?.origen ?? ORIGEN_EJEMPLO : origenBorrador;
  const destino = hayViajeActivo ? lugares?.destino : destinoBorrador;
  const origenConfirmado = origen.id !== ORIGEN_EJEMPLO.id;
  const bloqueandoSolicitud = verificandoViajeActivo || recuperacion === "error";

  const direccionOrigen = hayViajeActivo && !lugares
    ? "Origen del viaje sin confirmar"
    : origenConfirmado ? origen.nombre : "Selecciona tu punto de recojo";

  const continuarViaje = () => {
    if (useViajeStore.getState().recuperacion === "error") void reintentar();
    else abrirViaje();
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

    return direccionesValidas.slice(0, MAX_DESTINOS_FRECUENTES).map((d) => ({
      id: d.id,
      nombre: d.nombre,
      detalle: d.direccion,
      icono: (
        (d.icono || "location").replace("-outline", "")
      ) as keyof typeof Ionicons.glyphMap,
      coordenadas: d.coordenadas!,
      esGuardado: true,
    }));
  }, [perfil]);

  const irADestino = () => {
    if (hayViajeActivo) {
      void continuarViaje();
      return;
    }

    if (bloqueandoSolicitud) return;

    router.push("/destino");
  };

  // El lápiz abre la pantalla de destino con el campo de recojo activo
  const editarRecojo = () => {
    if (hayViajeActivo || bloqueandoSolicitud) return;

    router.push({ pathname: "/destino", params: { editar: "origen" } });
  };

  const opcionesDestinoFrecuente = (item: DestinoFrecuenteItem) => {
    if (hayViajeActivo || bloqueandoSolicitud) return;

    Alert.alert(item.nombre, item.detalle, [
      {
        text: "Editar",
        onPress: () => router.push("/direcciones-frecuentes"),
      },
      {
        text: "Quitar",
        style: "destructive",
        onPress: async () => {
          if (!userId) return;
          try {
            await pasajeroService.eliminarDireccion(userId, item.id);
            await recargar();
          } catch {
            Alert.alert("Aviso", "No se pudo quitar el destino.");
          }
        },
      },
      { text: "Cancelar", style: "cancel" },
    ]);
  };

  const seleccionarDestinoFrecuente = (item: DestinoFrecuenteItem) => {
    if (hayViajeActivo) {
      void continuarViaje();
      return;
    }

    if (bloqueandoSolicitud) return;

    if (!item.esGuardado || !item.coordenadas) {
      router.push("/direcciones-frecuentes");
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
          titulo={nombre ? `¡Hola, ${nombre}!` : "¡Hola!"}
          subtitulo="¿A dónde te llevamos hoy?"
          paddingInferior={4}
          hayNotificaciones={hayNoLeidas}
        />

        {/* Origen, destino y viaje activo */}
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
          abriendoViaje={verificandoViajeActivo}
          onIrADestino={irADestino}
          onEditarRecojo={editarRecojo}
          onLimpiarDestino={() => setDestino(null)}
          onContinuarViaje={continuarViaje}
        />

        {errorGps && (
          <Text accessibilityRole="button" style={[styles.avisoTexto, { color: colores.error }]} onPress={reintentarGps}>
            {errorGps} Reintentar
          </Text>
        )}
        {errorRecuperacion && (
          <Text accessibilityRole="alert" style={[styles.avisoTexto, { color: colores.error }]}>
            {errorRecuperacion}
          </Text>
        )}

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

        {/* Destinos frecuentes en burbujas */}
        <SeccionDestinosFrecuentesMapa
          colores={colores}
          bloqueandoSolicitud={bloqueandoSolicitud}
          destinosFrecuentes={destinosFrecuentes}
          onSeleccionarDestino={seleccionarDestinoFrecuente}
          onOpcionesDestino={opcionesDestinoFrecuente}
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
            recuperacion === "error"
              ? "Reintentar"
              : verificandoViajeActivo
                ? "Verificando viajes..."
                : hayViajeActivo
                  ? "Ver mi viaje"
                  : "Solicitar mototaxi"
          }
          onPress={recuperacion === "error" ? continuarViaje : solicitarMototaxi}
          cargando={verificandoViajeActivo}
          disabled={verificandoViajeActivo}
          mostrarIcono={!bloqueandoSolicitud}
          icono="arrow-forward"
          estilo={styles.botonSolicitar}
        />
      </ScrollView>

      <ModalDivulgacionUbicacion
        visible={mostrarDivulgacion}
        onAceptar={aceptarDivulgacion}
        onRechazar={rechazarDivulgacion}
      />
    </View>
  );
}
