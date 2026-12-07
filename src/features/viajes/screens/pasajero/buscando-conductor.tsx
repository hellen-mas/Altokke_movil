import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { CabeceraFlujoViaje } from "@/features/viajes/components/CabeceraFlujoViaje";
import { ALTO_PIE_PANEL, ESPACIO_OCULTO_PANEL, PanelDeslizableViaje } from "@/features/viajes/components/PanelDeslizableViaje";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { MapaBase } from "@/features/viajes/components/MapaBase";
import { PulsoBusqueda } from "@/features/viajes/components/PulsoBusqueda";
import { ModalChatInApp } from "@/features/viajes/components/ModalChatInApp";
import { DatosConductorPasajero } from "@/features/viajes/components/DatosConductorPasajero";
import { EstadoRecuperacionViaje } from "@/features/viajes/components/EstadoRecuperacionViaje";
import { SeccionOfertasYResumen } from "@/features/viajes/components/SeccionOfertasYResumen";
import { BotonPrincipal } from "@/shared/components/ui";
import { CENTRO_BAGUA } from "@/features/viajes/constants/pasajero";
import { useResumenViajeActivo } from "@/features/viajes/hooks/use-resumen-viaje";
import { useAperturaChatPasajero } from "@/features/viajes/hooks/useInAppComunicacion";
import { useCancelarViaje } from "@/features/viajes/hooks/use-cancelar-viaje";
import { useClaveViaje, useSeguimientoViaje, useViaje } from "@/features/viajes/context/ViajeContext";
import { useOfertasViaje } from "@/features/viajes/hooks/use-ofertas-viaje";
import { useViajeStore } from "@/features/viajes/store/viajeStore";
import { useConductorViaje } from "@/features/viajes/hooks/use-conductor-viaje";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { ModalCancelarViaje } from "../../components/ModalCancelarViaje";
import { styles } from "./buscando-conductor.styles";

// Si nadie acepta en este tiempo, se avisa que no hay conductores disponibles
const TIEMPO_MAXIMO_BUSQUEDA = 2 * 60 * 1000;

export default function PantallaBuscandoConductor() {
  return <BusquedaViaje key={useClaveViaje()} />;
}

function BusquedaViaje() {
  const { colores } = useAltokkeTheme();
  // Alto que tapa el panel; el mapa lo usa para centrarse en la parte visible.
  const [margenMapa, setMargenMapa] = useState(0);
  // Parte de la lista escondida bajo la pantalla según la posición del panel.
  const [espacioOculto, setEspacioOculto] = useState(ESPACIO_OCULTO_PANEL);
  const { solicitarCancelacion, cancelando, esCancelable, modalVisible, cerrarModal, confirmarCancelacion } = useCancelarViaje();

  const { viajeActivo: viaje, viajeActivoId, versionCuenta } = useViaje();
  const { abrirViaje, conexionViaje } = useSeguimientoViaje();
  const resumen = useResumenViajeActivo(viaje);
  const conductorEncontrado = Boolean(viaje?.conductor_id && viaje.estado !== "buscando");
  const consultaConductor = useConductorViaje(viaje);
  const { conductor } = consultaConductor;
  const { abrir: abrirChat, ...modalChat } = useAperturaChatPasajero(viaje);

  const [sinConductor, setSinConductor] = useState(false);
  const [intento, setIntento] = useState(0);
  const ofertas = useOfertasViaje(viaje?.estado === "buscando" ? viajeActivoId : null, versionCuenta);

  useEffect(() => {
    if (conductorEncontrado) return;
    const espera = setTimeout(() => setSinConductor(true), TIEMPO_MAXIMO_BUSQUEDA);
    return () => clearTimeout(espera);
  }, [conductorEncontrado, intento]);

  const mostrarSinConductor = sinConductor && !conductorEncontrado;

  if (!resumen || !viaje?.estado || viaje.estado === "finalizado") return <EstadoRecuperacionViaje />;

  const {
    origen,
    origenLugar,
    destino,
    servicio,
    metodoPago,
    ruta,
    tarifa,
    tarifaAcordada,
  } = resumen;

  const seguirBuscando = () => {
    setSinConductor(false);
    setIntento((n) => n + 1);
  };

  return (
    <GestureHandlerRootView style={[styles.pantalla, { backgroundColor: colores.fondo }]}>
      <CabeceraFlujoViaje
        titulo={
          conductorEncontrado
            ? "Conductor encontrado"
            : "Buscando conductor"
        }
        subtitulo={
          conductorEncontrado
            ? "Tu conductor aceptó la solicitud"
            : "Estamos esperando una respuesta"
        }
        mostrarRegreso={false}
      />

      <View style={styles.zonaMapa}>
        <MapaBase
          centro={CENTRO_BAGUA}
          origen={origen}
          destino={destino.coordenadas}
          ruta={ruta}
          conductores={
            conductorEncontrado && conductor?.lat != null && conductor?.lng != null
              ? [{ latitude: conductor.lat, longitude: conductor.lng }]
              : []
          }
          margenInferior={margenMapa}
          style={styles.mapaCompleto}
        />

        <PanelDeslizableViaje
          alCambiarAlturaPanel={setMargenMapa}
          alCambiarEspacioOculto={setEspacioOculto}
          footer={
            <View
              style={[
                styles.pieFijo,
                { backgroundColor: colores.superficie },
              ]}
            >
              {conductorEncontrado ? (
                <BotonPrincipal
                  titulo="Ver mi viaje"
                  mostrarIcono
                  icono="arrow-forward"
                  onPress={abrirViaje}
                />
              ) : (
                <Pressable
                  onPress={solicitarCancelacion}
                  disabled={cancelando || !esCancelable || ofertas.accionesBloqueadas}
                  style={({ pressed }) => [
                    styles.botonCancelar,
                    {
                      borderColor: colores.error,
                      backgroundColor: colores.superficie,
                      marginTop: 0,
                      marginBottom: 0,
                    },
                    (pressed || cancelando) && {
                      backgroundColor: colores.errorFondo,
                    },
                    cancelando && { opacity: 0.6 },
                  ]}
                >
                  <Text
                    style={[
                      styles.botonCancelarTexto,
                      { color: colores.error },
                    ]}
                  >
                    {cancelando ? "Cancelando..." : "Cancelar viaje"}
                  </Text>
                </Pressable>
              )}
            </View>
          }
        >

          <BottomSheetScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.contenido, { paddingBottom: ALTO_PIE_PANEL + espacioOculto }]}
          >
            {conductorEncontrado ? (
              <>
                <View
                  style={[
                    styles.avisoEncontrado,
                    {
                      backgroundColor: colores.exitoFondo,
                      borderColor: colores.primario,
                    },
                  ]}
                >
                  <Ionicons
                    name="checkmark-circle"
                    size={22}
                    color={colores.exitoTexto}
                  />
                  <Text style={[styles.avisoTexto, { color: colores.texto }]}>
                    ¡Encontramos un conductor para ti!
                  </Text>
                </View>

                {/* Conductor */}
                <Text style={[styles.seccion, { color: colores.texto }]}>
                  Tu conductor
                </Text>
                <DatosConductorPasajero consulta={consultaConductor} />

                <View style={styles.acciones}>
                  <Pressable
                    onPress={() => {
                      Alert.alert(
                        "Comunicación segura",
                        "Por tu seguridad y privacidad (Ley 29733), comunícate con tu conductor a través del chat de la app.",
                        [{ text: "Abrir chat", onPress: abrirChat }, { text: "Cancelar", style: "cancel" }]
                      );
                    }}
                    style={({ pressed }) => [
                      styles.accion,
                      { backgroundColor: colores.exitoFondo },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Ionicons name="call" size={18} color={colores.exitoTexto} />
                    <Text
                      style={[styles.accionTexto, { color: colores.exitoTexto }]}
                    >
                      Llamar
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={abrirChat}
                    style={({ pressed }) => [
                      styles.accion,
                      { backgroundColor: colores.exitoFondo },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Ionicons
                      name="chatbubble-ellipses"
                      size={18}
                      color={colores.exitoTexto}
                    />
                    <Text
                      style={[styles.accionTexto, { color: colores.exitoTexto }]}
                    >
                      Mensaje
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : mostrarSinConductor ? (
              <View
                style={[
                  styles.buscando,
                  styles.tarjetaEstado,
                  {
                    backgroundColor: colores.campo,
                    borderColor: colores.linea,
                  },
                ]}
              >
                <Ionicons
                  name="time-outline"
                  size={42}
                  color={colores.secundario}
                />
                <Text style={[styles.buscandoTitulo, { color: colores.texto }]}>
                  La búsqueda está tardando
                </Text>
                <Text
                  style={[
                    styles.buscandoDetalle,
                    { color: colores.secundario, fontVariant: ["tabular-nums"] },
                  ]}
                >
                  Puedes seguir esperando o cancelar la búsqueda.
                </Text>
                <View style={styles.botonSeguir}>
                  <BotonPrincipal titulo="Seguir buscando" onPress={seguirBuscando} />
                </View>
              </View>
            ) : (
              <View
                style={[
                  styles.buscando,
                  styles.tarjetaEstado,
                  {
                    backgroundColor: colores.superficie,
                    borderColor: colores.linea,
                  },
                ]}
              >
                <PulsoBusqueda />
                <Text style={[styles.buscandoTitulo, { color: colores.texto }]}>
                  Buscando un conductor
                </Text>
                <Text
                  style={[
                    styles.buscandoDetalle,
                    { color: colores.secundario, fontVariant: ["tabular-nums"] },
                  ]}
                >
                  Te avisaremos cuando un conductor acepte y puedas usar el chat.
                </Text>
              </View>
            )}

            <EstadoRecuperacionViaje enContenido />
            {conexionViaje === "interrumpido" && (
              <Text accessibilityRole="button" style={{ color: colores.secundario }}
                onPress={() => void useViajeStore.getState().conciliarViajeActivo(viaje.id, versionCuenta)}>
                Mostramos el último estado del viaje. Consultar de nuevo
              </Text>
            )}
            {ofertas.error ? (
              <Text accessibilityRole="button" onPress={ofertas.reintentar} style={{ color: colores.error }}>
                {ofertas.tieneDatosPrevios ? "No se pudieron actualizar las ofertas. Se conserva la última lista."
                  : "No se pudieron consultar las ofertas."} Reintentar
              </Text>
            ) : ofertas.conexion === "interrumpida" ? (
              <Text accessibilityRole="button" onPress={ofertas.reintentar} style={{ color: colores.secundario }}>
                Las ofertas pueden tardar en actualizarse. Consultar de nuevo
              </Text>
            ) : ofertas.cargando ? (
              <Text style={{ color: colores.secundario }}>Consultando ofertas…</Text>
            ) : null}
            <SeccionOfertasYResumen
              ofertas={ofertas.ofertas}
              conductorEncontrado={conductorEncontrado}
              aceptandoOfertaId={ofertas.aceptandoOfertaId}
              accionesBloqueadas={ofertas.accionesBloqueadas}
              onIgnorarOferta={ofertas.ignorar}
              onAceptarOferta={ofertas.aceptar}
              origenNombre={origenLugar.nombre}
              destinoNombre={destino.nombre}
              servicio={servicio}
              metodoPago={metodoPago}
              tarifa={ofertas.confirmada?.tarifa_final ?? tarifa}
              tarifaAcordada={Boolean(ofertas.confirmada) || tarifaAcordada}
              colores={colores}
            />
          </BottomSheetScrollView>
        </PanelDeslizableViaje>
      </View>

      <ModalChatInApp
        {...modalChat}
        rolUsuario="pasajero"
        fotoParticipante={conductor?.foto}
      />
      <ModalCancelarViaje
        visible={modalVisible && (esCancelable || cancelando)}
        rol="pasajero"
        onConfirmar={confirmarCancelacion}
        onCerrar={cerrarModal}
        cargando={cancelando}
      />
    </GestureHandlerRootView>
  );
}
