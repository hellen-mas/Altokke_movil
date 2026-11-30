import { Ionicons } from "@expo/vector-icons";
import { Redirect, router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { CabeceraFlujoViaje } from "@/features/viajes/components/CabeceraFlujoViaje";
import { ALTO_PIE_PANEL, ESPACIO_OCULTO_PANEL, PanelDeslizableViaje } from "@/features/viajes/components/PanelDeslizableViaje";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { MapaBase } from "@/features/viajes/components/MapaBase";
import { PulsoBusqueda } from "@/features/viajes/components/PulsoBusqueda";
import { TarjetaConductor } from "@/features/viajes/components/TarjetaConductor";
import { SeccionOfertasYResumen } from "@/features/viajes/components/SeccionOfertasYResumen";
import { BotonPrincipal } from "@/shared/components/ui";
import { CENTRO_BAGUA } from "@/features/viajes/constants/pasajero";
import { useResumenViaje } from "@/features/viajes/hooks/use-resumen-viaje";
import { useCancelarViaje } from "@/features/viajes/hooks/use-cancelar-viaje";
import { useViaje } from "@/features/viajes/context/ViajeContext";
import { useViajeEnVivo } from "@/features/viajes/hooks/use-viaje-en-vivo";
import { useConductorViaje } from "@/features/viajes/hooks/use-conductor-viaje";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { escribirConductor } from "@/features/viajes/utils/contacto";
import { ModalCancelarViaje } from "../../components/ModalCancelarViaje";
import { supabase } from "@/shared/api/supabase";
import {
  contraofertaService,
  type ContraofertaViaje,
} from "@/features/viajes/services/contraofertaService";
import type { PuntoMapa } from "@/features/viajes/types/tiposMapa";
import { styles } from "./buscando-conductor.styles";

// Si nadie acepta en este tiempo, se avisa que no hay conductores disponibles
const TIEMPO_MAXIMO_BUSQUEDA = 2 * 60 * 1000;

export default function PantallaBuscandoConductor() {
  const { colores } = useAltokkeTheme();
  // Alto que tapa el panel; el mapa lo usa para centrarse en la parte visible.
  const [margenMapa, setMargenMapa] = useState(0);
  // Parte de la lista escondida bajo la pantalla según la posición del panel.
  const [espacioOculto, setEspacioOculto] = useState(ESPACIO_OCULTO_PANEL);
  const resumen = useResumenViaje();
  const { solicitarCancelacion, cancelando, modalVisible, cerrarModal, confirmarCancelación } = useCancelarViaje("buscando");

  const { viajeActivoId } = useViaje();
  const { viaje } = useViajeEnVivo(viajeActivoId);
  const conductorEncontrado = Boolean(viaje?.conductor_id);
  const conductor = useConductorViaje(viajeActivoId, viaje?.conductor_id);

  const [sinConductor, setSinConductor] = useState(false);
  const [intento, setIntento] = useState(0);
  const [conductoresEnLinea, setConductoresEnLinea] = useState<PuntoMapa[]>([]);
  const [ofertas, setOfertas] = useState<ContraofertaViaje[]>([]);
  const [aceptandoOfertaId, setAceptandoOfertaId] = useState<string | null>(null);

  // Consulta en tiempo real de conductores en línea reales desde Supabase
  useEffect(() => {
    let activo = true;

    const cargarConductores = async () => {
      try {
        const { data, error } = await supabase
          .from("conductores_perfil")
          .select("usuario_id, lat_actual, lng_actual")
          .eq("en_linea", true)
          .eq("estado", "aprobado");

        if (!error && data && activo) {
          const mapeados: PuntoMapa[] = data
            .filter((c) => c.lat_actual != null && c.lng_actual != null)
            .map((c) => ({
              latitude: Number(c.lat_actual),
              longitude: Number(c.lng_actual),
            }));
          setConductoresEnLinea(mapeados);
        }
      } catch (err) {
        console.warn("Aviso consultando conductores en línea:", err);
      }
    };

    cargarConductores();
    const interval = setInterval(cargarConductores, 12000);

    return () => {
      activo = false;
      clearInterval(interval);
    };
  }, []);

  // Suscripción Realtime a contraofertas de conductores para este viaje
  useEffect(() => {
    if (!viajeActivoId) return;

    let activo = true;

    const refrescarOfertas = async () => {
      const lista = await contraofertaService.obtenerOfertasViaje(viajeActivoId);
      if (activo) setOfertas(lista);
    };

    refrescarOfertas();
    const desuscribir = contraofertaService.suscribirOfertas(viajeActivoId, refrescarOfertas);

    return () => {
      activo = false;
      desuscribir();
    };
  }, [viajeActivoId]);

  const aceptarContraoferta = async (ofertaId: string) => {
    try {
      setAceptandoOfertaId(ofertaId);
      const res = await contraofertaService.seleccionarOferta(ofertaId);
      if (res?.success) {
        router.replace("/viaje-activo");
      } else {
        Alert.alert(
          "Oferta no disponible",
          "La contraoferta ha expirado o ya no está disponible."
        );
      }
    } catch (err: unknown) {
      const mensaje = err instanceof Error ? err.message : "No se pudo aceptar la contraoferta.";
      Alert.alert("Error", mensaje);
    } finally {
      setAceptandoOfertaId(null);
    }
  };

  useEffect(() => {
    if (conductorEncontrado) return;
    const espera = setTimeout(() => setSinConductor(true), TIEMPO_MAXIMO_BUSQUEDA);
    return () => clearTimeout(espera);
  }, [conductorEncontrado, intento]);

  const mostrarSinConductor = sinConductor && !conductorEncontrado;

  // Si se entra sin haber armado un viaje, se vuelve a pedir el destino
  if (!resumen) {
    return <Redirect href="/destino" />;
  }

  const {
    origen,
    origenLugar,
    destino,
    servicio,
    metodoPago,
    ruta,
  } = resumen;
  const tarifa = Number(viaje?.tarifa_final ?? viaje?.tarifa_estimada ?? resumen.tarifa);

  const verMiViaje = () => {
    router.replace("/viaje-activo");
  };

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
              : conductoresEnLinea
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
                  onPress={verMiViaje}
                />
              ) : (
                <Pressable
                  onPress={solicitarCancelacion}
                  disabled={cancelando}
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
                <TarjetaConductor conductor={conductor} />

                <View style={styles.acciones}>
                  <Pressable
                    onPress={() => {
                      Alert.alert(
                        "Comunicación segura",
                        "Por tu seguridad y privacidad (Ley 29733), comunícate con tu conductor a través del chat de la app.",
                        [{ text: "Entendido" }]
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
                    onPress={() => escribirConductor(conductor?.telefono)}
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
                  Nadie aceptó tu viaje todavía. Puedes seguir esperando o cancelar.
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
                  Buscando el mototaxi más cercano
                </Text>
                <Text
                  style={[
                    styles.buscandoDetalle,
                    { color: colores.secundario, fontVariant: ["tabular-nums"] },
                  ]}
                >
                  Esto puede tardar unos segundos. No cierres la aplicación.
                </Text>
              </View>
            )}

            <SeccionOfertasYResumen
              ofertas={ofertas}
              conductorEncontrado={conductorEncontrado}
              aceptandoOfertaId={aceptandoOfertaId}
              onIgnorarOferta={(ofertaId) =>
                setOfertas((prev) => prev.filter((item) => item.id !== ofertaId))
              }
              onAceptarOferta={aceptarContraoferta}
              origenNombre={origenLugar.nombre}
              destinoNombre={destino.nombre}
              servicio={servicio}
              metodoPago={metodoPago}
              tarifa={tarifa}
              colores={colores}
            />
          </BottomSheetScrollView>
        </PanelDeslizableViaje>
      </View>

      <ModalCancelarViaje
        visible={modalVisible}
        rol="pasajero"
        onConfirmar={confirmarCancelación}
        onCerrar={cerrarModal}
        cargando={cancelando}
      />
    </GestureHandlerRootView>
  );
}
