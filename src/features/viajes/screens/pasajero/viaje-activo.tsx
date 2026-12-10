import { useState } from "react";
import {
  Alert,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CabeceraFlujoViaje } from "@/features/viajes/components/CabeceraFlujoViaje";
import { ALTO_PIE_PANEL, ESPACIO_OCULTO_PANEL, PanelDeslizableViaje } from "@/features/viajes/components/PanelDeslizableViaje";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AvisoMapaViaje } from "@/features/viajes/components/AvisoMapaViaje";
import { MapaBase } from "@/features/viajes/components/MapaBase";
import { ContenidoViajeActivo } from "@/features/viajes/components/ContenidoViajeActivo";
import { EstadoRecuperacionViaje } from "@/features/viajes/components/EstadoRecuperacionViaje";
import { BotonSosEmergencia } from "@/features/viajes/components/BotonSosEmergencia";
import { ModalChatInApp } from "@/features/viajes/components/ModalChatInApp";
import { BotonPrincipal } from "@/shared/components/ui";
import {
  CENTRO_BAGUA,
} from "@/features/viajes/constants/pasajero";
import { useResumenViajeActivo } from "@/features/viajes/hooks/use-resumen-viaje";
import { useClaveViaje, useSeguimientoViaje, useViaje } from "@/features/viajes/context/ViajeContext";
import { useViajeStore } from "@/features/viajes/store/viajeStore";
import { useAperturaChatPasajero } from "@/features/viajes/hooks/useInAppComunicacion";
import { useCancelarViaje } from "@/features/viajes/hooks/use-cancelar-viaje";
import { usePuntoConLimite } from "@/features/viajes/hooks/use-punto-con-limite";
import { useRutaReal } from "@/features/viajes/hooks/use-ruta-real";
import { useConductorViaje } from "@/features/viajes/hooks/use-conductor-viaje";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import {
  formatearHora,
} from "@/features/viajes/utils/viaje";
import { obtenerResumenPago } from "@/features/viajes/utils/pagoViajePasajero";
import { router } from "expo-router";
import { horasRegistradasViaje } from "@/features/viajes/utils/viajePasajero";
import { ModalCancelarViaje } from "../../components/ModalCancelarViaje";

// Estados reales del viaje, en el orden en que avanza la barra de progreso
const ESTADOS_PROGRESO = [
  "aceptado",
  "en_camino_origen",
  "esperando_pasajero",
  "en_viaje",
  "finalizado",
];

// Etapas en las que el conductor todavía va hacia el punto de recojo del pasajero
const ETAPAS_HACIA_RECOJO = ["aceptado", "en_camino_origen", "esperando_pasajero"];

const ETAPAS = ["Aceptado", "En camino", "Te espera", "En viaje", "Llegaste"];

const SUBTITULOS_ETAPA = [
  "Tu conductor aceptó el viaje",
  "Tu conductor va hacia ti",
  "Tu conductor te está esperando",
  "En camino a tu destino",
  "Llegaste a tu destino",
];

// Cada cuánto se pregunta la ubicación del conductor mientras dura el viaje
const REFRESCO_UBICACION_MS = 5000;

export default function PantallaViajeActivo() {
  return <SeguimientoActivo key={useClaveViaje()} />;
}

function SeguimientoActivo() {
  const { colores } = useAltokkeTheme();
  // Alto que tapa el panel; el mapa lo usa para centrarse en la parte visible.
  const [margenMapa, setMargenMapa] = useState(0);
  // Parte de la lista escondida bajo la pantalla según la posición del panel.
  const [espacioOculto, setEspacioOculto] = useState(ESPACIO_OCULTO_PANEL);
  const { viajeActivo: viaje, viajeActivoId, recuperacion, versionCuenta } = useViaje();
  const { conectado, conexionViaje, abrirViaje } = useSeguimientoViaje();
  const resumen = useResumenViajeActivo(viaje);

  const consultaConductor = useConductorViaje(
    viaje, viaje?.estado === "finalizado" ? undefined : REFRESCO_UBICACION_MS,
  );
  const { conductor, asignacion, posicion: ubicacionReal, posicionDesactualizada } = consultaConductor;
  const { abrir: abrirChat, ...modalChat } = useAperturaChatPasajero(viaje);

  const estadoViaje = viaje?.estado ?? undefined;
  const etapa = estadoViaje ? ESTADOS_PROGRESO.indexOf(estadoViaje) : -1;
  const terminado = estadoViaje === "finalizado";

  const {
    solicitarCancelacion,
    cancelando,
    esCancelable,
    modalVisible,
    cerrarModal,
    confirmarCancelacion,
  } = useCancelarViaje();

  // Tramo restante (P-06): del conductor al punto de recojo mientras va a buscar al
  // pasajero, y del conductor al destino durante el viaje. La posición se limita
  // (50 m y 15 s) para no consultar OSRM con cada actualización del GPS.
  const anclaConductor = usePuntoConLimite(terminado ? null : ubicacionReal, asignacion);
  const yendoAlRecojo = estadoViaje !== undefined && ETAPAS_HACIA_RECOJO.includes(estadoViaje);
  const objetivoConductor = yendoAlRecojo
    ? resumen?.origen
    : resumen?.destino.coordenadas;
  const tramoRestante = useRutaReal(
    anclaConductor,
    terminado ? null : objetivoConductor
  );

  if (!resumen || !viaje || etapa < 0) return <EstadoRecuperacionViaje />;

  const { origen, origenLugar, destino, minutos, ruta } = resumen;

  // Con posición real se dibuja solo lo que falta recorrer; si no, la ruta completa.
  const usarTramoRestante = Boolean(anclaConductor && !terminado && tramoRestante.ruta.length >= 2);
  const rutaMapa = usarTramoRestante ? tramoRestante.ruta : ruta;
  const posicionMoto = terminado ? null : ubicacionReal;
  const ubicacionDesactualizada = !terminado && Boolean(posicionMoto) &&
    (!conectado || posicionDesactualizada);

  const { inicio: horaSalida, fin } = horasRegistradasViaje(viaje);
  const horaLlegada = terminado ? fin : horaSalida && minutos !== null ? new Date(horaSalida.getTime() + minutos * 60000) : null;

  const compartirViaje = () => {
    Share.share({
      message: `Sigue mi viaje en Altokke: voy de ${origenLugar.nombre} a ${destino.nombre}.` +
        (horaLlegada ? ` ${terminado ? "Llegada registrada" : "Llegada estimada"}: ${formatearHora(horaLlegada)}.` : ""),
    }).catch(() => {
      Alert.alert("No se pudo compartir el viaje", "Inténtalo de nuevo.");
    });
  };

  return (
    <GestureHandlerRootView style={[styles.pantalla, { backgroundColor: colores.fondo }]}>
      <CabeceraFlujoViaje
        titulo={terminado ? "Viaje finalizado" : "Viaje en curso"}
        subtitulo={SUBTITULOS_ETAPA[etapa]}
        mostrarRegreso={false}
      >
        {/* Progreso del viaje */}
        <View style={styles.progreso}>
          <View style={styles.pasos}>
            <View style={styles.pista}>
              <View
                style={[
                  styles.pistaRelleno,
                  {
                    width: `${(etapa / (ETAPAS.length - 1)) * 100}%`,
                    backgroundColor: colores.primario,
                  },
                ]}
              />
            </View>

            {ETAPAS.map((nombre, indice) => (
              <View key={nombre} style={styles.paso}>
                <View
                  style={[
                    styles.punto,
                    indice <= etapa && {
                      backgroundColor: colores.primario,
                      borderColor: colores.primario,
                    },
                    indice === etapa && {
                      borderColor: colores.exitoTexto,
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.pasoTexto,
                    indice <= etapa && styles.pasoTextoAlcanzado,
                  ]}
                  numberOfLines={1}
                >
                  {nombre}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.tiempo}>
            <Text style={styles.tiempoValor}>
              {terminado ? 0 : minutos} min
            </Text>
            <Text style={styles.tiempoEtiqueta}>Tiempo estimado</Text>
          </View>
        </View>
      </CabeceraFlujoViaje>

      <View style={styles.zonaMapa}>
        <MapaBase
          centro={CENTRO_BAGUA}
          origen={origen}
          destino={destino.coordenadas}
          ruta={rutaMapa}
          conductores={posicionMoto ? [posicionMoto] : []}
          margenInferior={margenMapa}
          style={styles.mapaCompleto}
        />

        <AvisoMapaViaje
          aproximada={usarTramoRestante ? tramoRestante.esRespaldo : resumen.rutaEsRespaldo}
          calculando={usarTramoRestante ? tramoRestante.cargando : resumen.cargandoRuta}
          avisoUbicacion={ubicacionDesactualizada ? "Última posición del conductor. Sin actualización reciente." : undefined}
        />

        {/* Botón de Pánico y Auxilio SOS */}
        <View style={styles.contenedorSos}>
          <BotonSosEmergencia
            viajeId={viajeActivoId ?? undefined}
          />
        </View>

        <PanelDeslizableViaje
          alCambiarAlturaPanel={setMargenMapa}
          alCambiarEspacioOculto={setEspacioOculto}
          footer={
            terminado ? (
              <View style={styles.pieFijo}>
                <BotonPrincipal
                  titulo="Calificar viaje"
                  onPress={abrirViaje}
                  disabled={recuperacion !== "existente"}
                />
              </View>
            ) : undefined
          }
        >
          <ContenidoViajeActivo
            espacioFinal={ALTO_PIE_PANEL + espacioOculto}
            conexionViaje={conexionViaje}
            onConsultarViaje={() => {
              if (viajeActivoId) void useViajeStore.getState().conciliarViajeActivo(viajeActivoId, versionCuenta);
            }}
            terminado={terminado}
            ubicacionReal={Boolean(ubicacionReal) && !ubicacionDesactualizada}
            consultaConductor={consultaConductor}
            origenLugar={origenLugar}
            destino={destino}
            horaSalida={horaSalida}
            horaLlegada={horaLlegada}
            pago={obtenerResumenPago(viaje)}
            esCancelable={esCancelable}
            cancelando={cancelando}
            colores={colores}
            onLlamarConductor={() => {
              Alert.alert(
                "Comunicación segura",
                "Por tu seguridad y privacidad (Ley 29733), comunícate con tu conductor a través del chat de la app.",
                [
                  { text: "Abrir chat", onPress: abrirChat },
                  { text: "Cancelar", style: "cancel" },
                ]
              );
            }}
            onEscribirConductor={abrirChat}
            onCompartirViaje={compartirViaje}
            onReportarProblema={() => router.push({ pathname: "/reportar-viaje", params: { viajeId: viaje.id } })}
            onSolicitarCancelacion={solicitarCancelacion}
            formatearHora={formatearHora}
          />
        </PanelDeslizableViaje>
      </View>

      {/* MODAL DE CHAT IN-APP SEGURO */}
      <ModalChatInApp
        {...modalChat}
        rolUsuario="pasajero"
        fotoParticipante={conductor?.foto}
      />

      {/* MODAL DE CANCELACIÓN */}
      <ModalCancelarViaje
        visible={modalVisible && (esCancelable || cancelando)}
        rol="pasajero"
        advertenciaLlegada={
          estadoViaje === "esperando_pasajero"
        }
        onConfirmar={confirmarCancelacion}
        onCerrar={cerrarModal}
        cargando={cancelando}
      />
      
    </GestureHandlerRootView>
  );
}

const TAMANO_PUNTO = 14;

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
  },
  
  zonaMapa: {
    flex: 1,
    position: "relative",
  },

  contenedorSos: {
    position: "absolute",
    top: 14,
    right: 14,
    zIndex: 10,
  },

  mapaCompleto: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },

  pieFijo: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },

  progreso: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: "#F0F5F2",
  },

  pasos: {
    flex: 1,
    flexDirection: "row",
  },

  pista: {
    position: "absolute",
    top: TAMANO_PUNTO / 2 - 1,
    left: "12.5%",
    right: "12.5%",
    height: 2,
    backgroundColor: "#C9D8CF",
  },

  pistaRelleno: {
    height: 2,
  },

  paso: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },

  punto: {
    width: TAMANO_PUNTO,
    height: TAMANO_PUNTO,
    borderRadius: TAMANO_PUNTO / 2,
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#C9D8CF",
  },

  pasoTexto: {
    fontSize: 10,
    color: "#64776D",
  },

  pasoTextoAlcanzado: {
    fontWeight: "700",
    color: "#286847",
  },

  tiempo: {
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#E0F3E7",
  },

  tiempoValor: {
    fontVariant: ["tabular-nums"],
    fontSize: 16,
    fontWeight: "800",
    color: "#286847",
  },

  tiempoEtiqueta: {
    fontSize: 9,
    color: "#52675A",
  },
});
