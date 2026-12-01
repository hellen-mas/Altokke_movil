import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, ScrollView, View } from "react-native";
import { supabase } from "@/shared/api/supabase";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { conductorService } from "@/features/conductores/services/conductorService";
import {
  iniciarRastreoSegundoPlano,
  detenerRastreoSegundoPlano,
} from "@/features/conductores/services/rastreoGpsConductor";
import * as Location from "expo-location";
import { useTemaConductor } from "@/features/conductores/theme/temaConductor";
import { ModalCancelarViaje } from "@/features/viajes/components/ModalCancelarViaje";
import { ModalChatInApp } from "@/features/viajes/components/ModalChatInApp";
import { viajeService } from "@/features/viajes/services/viajeService";
import { formatearSoles } from "@/shared/utils/formato";
import { crearEstilos } from "./viaje-activo.styles";
import {
  ACCION_POR_ESTADO,
  AccionesViajeConductor,
  CabeceraYMapaViajeConductor,
  DetallesViajeConductor,
  ESTADOS_CANCELABLES,
  TITULO_POR_ESTADO,
  VistaCargaViajeConductor,
  VistaSinViajeConductor,
} from "./viaje-activo.componentes";

// El tipo del viaje sale directo de lo que devuelve el servicio 
type ViajeConductor = NonNullable<
  Awaited<ReturnType<typeof conductorService.obtenerViajeActivoConductor>>
>;

// Columnas del "vuelto inteligente" (migración de Juan); aún no están en los tipos generados
type DatosVuelto = { paga_con?: number | null; vuelto_estimado?: number | null };

/** Saca el texto de un error, venga de JavaScript o de Supabase (que NO es instancia de Error) */
function mensajeDeError(error: unknown, porDefecto: string): string {
  return (error as { message?: string } | null)?.message ?? porDefecto;
}

export default function ViajeActivoConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const { userId } = useAuth();
  const [viaje, setViaje] = useState<ViajeConductor | null>(null);
  const [pasajeroCargado, setPasajeroCargado] = useState<{ viajeId: string; nombre: string | null; foto: string | null } | null>(null);
  const [cargandoViaje, setCargandoViaje] = useState(true);
  const [avanzando, setAvanzando] = useState(false);
  const confirmandoCobro = useRef(false);
  const [modalCancelarVisible, setModalCancelarVisible] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [chatVisible, setChatVisible] = useState(false);

  // 1. Cargar el viaje activo CADA VEZ que se entra a la pantalla.
  //    Es una pestaña: queda montada, así que un useEffect normal solo cargaría la primera vez
  //    y al aceptar un segundo viaje se vería el anterior.
  useFocusEffect(
    useCallback(() => {
      let componenteActivo = true;

      const cargarViajeActivo = async () => {
        if (!userId) {
          setViaje(null);
          setCargandoViaje(false);
          return;
        }
        try {
          const datos = await conductorService.obtenerViajeActivoConductor(userId)
            ?? await conductorService.obtenerCobroPendiente(userId);
          // Si ya se muestra la tarjeta de cobro, no se borra al volver a la pantalla
          if (componenteActivo) {
            setViaje((anterior) => (anterior?.estado === "finalizado" && !datos ? anterior : datos));
          }
        } catch (error) {
          console.error("Error al recuperar el viaje del conductor:", error);
          if (componenteActivo) setViaje(null);
        } finally {
          if (componenteActivo) setCargandoViaje(false);
        }
      };

      void cargarViajeActivo();
      return () => {
        componenteActivo = false;
      };
    }, [userId])
  );

  // 2. Nombre del pasajero (RPC obtener_pasajero_viaje de Juan; si falla, se muestra "Pasajero")
  //    Se guarda junto con el id del viaje: así nunca se muestra el nombre de un viaje anterior.
  const viajeId = viaje?.id ?? null;
  useEffect(() => {
    if (!viajeId) return;
    let activo = true;
    void conductorService.obtenerPasajeroViaje(viajeId).then((pasajero) => {
      if (activo) setPasajeroCargado({ viajeId, nombre: pasajero?.nombreCompleto || null, foto: pasajero?.fotoUrl ?? null });
    });
    return () => {
      activo = false;
    };
  }, [viajeId]);
  const nombrePasajero = pasajeroCargado?.viajeId === viajeId ? pasajeroCargado.nombre : null;

  // 2.3 Suscripción Supabase Realtime a cambios en el viaje activo (cancelación por pasajero, etc.)
  useEffect(() => {
    if (!viajeId) return;

    let canalActivo = true;
    let revision = 0;
    let cancelacionMostrada = false;
    const aplicarCambio = (nuevo: ViajeConductor) => {
      if (nuevo.estado === "cancelado_pasajero") {
        if (cancelacionMostrada) return;
        cancelacionMostrada = true;
        void detenerRastreoSegundoPlano();
        setViaje((prev) => prev?.id === viajeId ? null : prev);
        Alert.alert("Viaje cancelado", "El pasajero ha cancelado la solicitud de viaje.", [
          { text: "Entendido", onPress: () => router.replace("/conductor/solicitudes") },
        ]);
        return;
      }
      setViaje((prev) => prev?.id === viajeId ? nuevo : prev);
    };

    const recargar = async () => {
      const turno = ++revision;
      try {
        const { data, error } = await supabase.from("viajes").select("*").eq("id", viajeId).maybeSingle();
        if (!canalActivo || revision !== turno || error) return;
        if (data) aplicarCambio(data);
        else setViaje((prev) => prev?.id === viajeId ? null : prev);
      } catch (error) {
        console.warn("No se pudo consultar el estado del viaje:", error);
      }
    };

    const canalViaje = supabase
      .channel(`viaje_activo_conductor_${viajeId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "viajes",
          filter: `id=eq.${viajeId}`,
        },
        (payload) => {
          if (!canalActivo) return;
          revision++;
          aplicarCambio(payload.new as ViajeConductor);
        }
      )
      .subscribe((estado) => {
        if (canalActivo && estado === "SUBSCRIBED") void recargar();
      });
    const app = AppState.addEventListener("change", (estado) => {
      if (estado === "active") void recargar();
    });

    return () => {
      canalActivo = false;
      app.remove();
      void supabase.removeChannel(canalViaje);
    };
  }, [viajeId]);

  // 2.5 Telemetría GPS en tiempo real (primer y segundo plano con Foreground Service)
  const rastrearViaje = Boolean(viajeId && viaje?.estado !== "finalizado");
  useEffect(() => {
    if (!userId || !viajeId || !rastrearViaje) return;

    let activo = true;
    let subscripcionGps: Location.LocationSubscription | null = null;

    const iniciarTelemetria = async () => {
      try {
        // Iniciar servicio en segundo plano persistente (Android Foreground Service)
        const rastreoIniciado = await iniciarRastreoSegundoPlano(userId);
        if (!activo || rastreoIniciado) return;

        const { status } = await Location.getForegroundPermissionsAsync();
        if (!activo || status !== Location.PermissionStatus.GRANTED) return;

        // Watcher de alta precisión en primer plano (5s o 15m)
        const sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 5000,
            distanceInterval: 15,
          },
          (posicion) => {
            if (!activo) return;
            void conductorService.actualizarUbicacion(
              userId,
              posicion.coords.latitude,
              posicion.coords.longitude
            ).catch((error) => console.warn("No se pudo transmitir la ubicación del viaje:", error));
          }
        );

        if (!activo) {
          sub.remove();
          return;
        }

        subscripcionGps = sub;
      } catch (err) {
        console.warn("Aviso al iniciar telemetría de viaje activo:", err);
      }
    };

    void iniciarTelemetria();

    return () => {
      activo = false;
      subscripcionGps?.remove();
      void detenerRastreoSegundoPlano();
    };
  }, [userId, viajeId, rastrearViaje]);

  // 3. Avanzar a la siguiente etapa con los RPC
  const ejecutarAvance = async () => {
    if (!viaje) return;
    const accion = ACCION_POR_ESTADO[viaje.estado ?? ""];
    if (!accion) return;

    setAvanzando(true);
    try {
      if (accion.siguiente === "finalizado") {
        // La tarifa final la fija el servidor; aquí no se envía ningún monto
        const finalizado = await viajeService.finalizarViaje(viaje.id);
        void detenerRastreoSegundoPlano();
        setViaje(finalizado);
      } else {
        const resultado = await conductorService.cambiarEstadoViaje(viaje.id, accion.siguiente);
        setViaje({ ...viaje, estado: resultado.estado_nuevo as ViajeConductor["estado"] });
      }
    } catch (error) {
      console.error("Error al avanzar la etapa del viaje:", error);
      Alert.alert("No se pudo actualizar el viaje", mensajeDeError(error, "Inténtalo de nuevo."));
    } finally {
      setAvanzando(false);
    }
  };

  const avanzarEtapa = () => {
    if (!viaje || avanzando) return;
    // Finalizar no tiene vuelta atrás: se pide confirmación
    if (viaje.estado === "en_viaje") {
      Alert.alert("Finalizar carrera", "¿Confirmas que llegaste al destino?", [
        { text: "Todavía no", style: "cancel" },
        { text: "Finalizar", onPress: () => void ejecutarAvance() },
      ]);
      return;
    }
    void ejecutarAvance();
  };

  // 4. Cancelación con motivo
  const puedeCancelar = Boolean(viaje) && ESTADOS_CANCELABLES.includes(viaje?.estado ?? "");

  const confirmarCancelacionConductor = async (motivo: string) => {
    if (!viaje || cancelando) return;
    if (!motivo.trim()) {
      Alert.alert("Motivo requerido", "Debes seleccionar un motivo de cancelación.");
      return;
    }
    setCancelando(true);
    try {
      const resultado = await conductorService.cancelarViajeConductor(viaje.id, motivo.trim());
      void detenerRastreoSegundoPlano();
      setModalCancelarVisible(false);
      setViaje(null);
      Alert.alert(
        "Viaje cancelado",
        resultado.reabierto
          ? "La solicitud volvió a estar disponible para otros conductores."
          : "El viaje fue cancelado correctamente.",
        [{ text: "Aceptar", onPress: () => router.replace("/conductor/solicitudes") }]
      );
    } catch (error) {
      console.error("Error al cancelar el viaje del conductor:", error);
      Alert.alert(
        "No se pudo cancelar",
        mensajeDeError(error, "Ocurrió un problema al cancelar el viaje.")
      );
    } finally {
      setCancelando(false);
    }
  };

  // ESTADO: cargando
  if (cargandoViaje) {
    return <VistaCargaViajeConductor styles={styles} colores={c} />;
  }

  // ESTADO: no hay viaje activo
  if (!viaje) {
    return <VistaSinViajeConductor styles={styles} colores={c} />;
  }

  // ESTADO: viaje en curso
  const accion = ACCION_POR_ESTADO[viaje.estado ?? ""];
  const encabezado = TITULO_POR_ESTADO[viaje.estado ?? ""] ?? TITULO_POR_ESTADO.aceptado;
  const origen = { latitude: viaje.origen_lat, longitude: viaje.origen_lng };
  const destino = { latitude: viaje.destino_lat, longitude: viaje.destino_lng };
  const distancia = viaje.distancia_km != null ? `${Number(viaje.distancia_km).toFixed(1)} km` : "—";
  const metodoPago = viaje.metodo_pago === "yape" ? "Yape" : viaje.metodo_pago === "plin" ? "Plin" : "Efectivo";

  // Datos para la tarjeta de cobro (HU-7.2): la tarifa final la fija el servidor al finalizar
  const montoCobro = Number(viaje.tarifa_final ?? viaje.tarifa_estimada);
  const { paga_con: pagaCon, vuelto_estimado: vueltoEstimado } = viaje as ViajeConductor & DatosVuelto;
  const vuelto =
    vueltoEstimado != null
      ? Number(vueltoEstimado)
      : pagaCon != null
        ? Math.max(Number(pagaCon) - montoCobro, 0)
        : null;

  const confirmarCobro = () => {
    Alert.alert(
      "Confirmar cobro",
      `¿Recibiste ${formatearSoles(montoCobro)} por el medio indicado (${metodoPago})?`,
      [
        { text: "Todavía no", style: "cancel" },
        {
          text: "Sí, recibido",
          onPress: async () => {
            if (confirmandoCobro.current) return;
            confirmandoCobro.current = true;
            try {
              await viajeService.confirmarPagoViaje(viaje.id);
              void detenerRastreoSegundoPlano();
              setViaje(null);
              router.replace("/conductor/solicitudes");
            } catch (error) {
              Alert.alert("Cobro pendiente", mensajeDeError(error, "Inténtalo nuevamente."));
            } finally {
              confirmandoCobro.current = false;
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.pantalla}>
      <CabeceraConductor titulo="Viaje activo" mostrarMarca mostrarAtras={false} compacta />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <CabeceraYMapaViajeConductor
          styles={styles}
          encabezado={encabezado}
          estadoViaje={viaje.estado ?? ""}
          viajeId={viaje.id}
          origen={origen}
          destino={destino}
        />

        <DetallesViajeConductor
          styles={styles}
          colores={c}
          nombrePasajero={nombrePasajero}
          metodoPago={metodoPago}
          origenTexto={viaje.origen_texto}
          destinoTexto={viaje.destino_texto}
          tarifaEstimada={Number(viaje.tarifa_estimada)}
          distancia={distancia}
          onAbrirChat={() => setChatVisible(true)}
        />

        <AccionesViajeConductor
          styles={styles}
          colores={c}
          accion={accion}
          avanzando={avanzando}
          cancelando={cancelando}
          puedeCancelar={puedeCancelar}
          estadoViaje={viaje.estado}
          montoCobro={montoCobro}
          distancia={distancia}
          pagaCon={pagaCon}
          vuelto={vuelto}
          onAvanzarEtapa={avanzarEtapa}
          metodoPago={metodoPago}
          onConfirmarCobro={confirmarCobro}
          onAbrirCancelar={() => setModalCancelarVisible(true)}
        />
      </ScrollView>

      <ModalCancelarViaje
        visible={modalCancelarVisible}
        rol="conductor"
        onConfirmar={confirmarCancelacionConductor}
        onCerrar={() => {
          if (!cancelando) setModalCancelarVisible(false);
        }}
        cargando={cancelando}
      />

      <ModalChatInApp
        visible={chatVisible}
        onCerrar={() => setChatVisible(false)}
        viajeId={viaje.id}
        usuarioActualId={userId}
        rolUsuario="conductor"
        fotoParticipante={pasajeroCargado?.viajeId === viaje.id ? pasajeroCargado.foto : null}
      />
    </View>
  );
}
