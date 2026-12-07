import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { supabase } from "@/shared/api/supabase";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { useViajeConductor } from "@/features/conductores/hooks/use-viaje-conductor";
import { conductorService } from "@/features/conductores/services/conductorService";
import type { ViajeConductor } from "@/features/conductores/utils/recuperacionViaje";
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
  AvisoViajeDesactualizado,
  CabeceraYMapaViajeConductor,
  DetallesViajeConductor,
  ESTADOS_CANCELABLES,
  TITULO_POR_ESTADO,
  VistaCargaViajeConductor,
  VistaErrorViajeConductor,
  VistaSinViajeConductor,
} from "./viaje-activo.componentes";

// Columnas del "vuelto inteligente" (migración de Juan); aún no están en los tipos generados
type DatosVuelto = { paga_con?: number | null; vuelto_estimado?: number | null };

/** Saca el texto de un error, venga de JavaScript o de Supabase (que NO es instancia de Error) */
function mensajeDeError(error: unknown, porDefecto: string): string {
  return (error as { message?: string } | null)?.message ?? porDefecto;
}

export default function ViajeActivoConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const { userId } = useAuth();
  const { panel } = useLocalSearchParams<{ panel?: string }>();
  const { estado, activo, cobroPendiente, desactualizado, consultando, recargar, aplicar, quitar } =
    useViajeConductor();
  // La carrera vigente va primero; "panel=cobro" abre el cobro si además hay una carrera
  const viaje = panel === "cobro" && cobroPendiente ? cobroPendiente : activo ?? cobroPendiente;
  const activoId = activo?.id ?? null;
  const viajeSeguido = useRef<string | null>(null);
  const [pasajeroCargado, setPasajeroCargado] = useState<{ viajeId: string; nombre: string | null; foto: string | null } | null>(null);
  const [avanzando, setAvanzando] = useState(false);
  const confirmandoCobro = useRef(false);
  const [modalCancelarVisible, setModalCancelarVisible] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [chatVisible, setChatVisible] = useState(false);

  // 1. Volver a consultar CADA VEZ que se entra a la pantalla.
  //    Es una pestaña: queda montada y al aceptar un segundo viaje se vería el anterior.
  useFocusEffect(
    useCallback(() => {
      void recargar();
    }, [recargar])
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
  //     Al volver a primer plano la consulta se repite sola (focusManager en app/_layout).
  useEffect(() => {
    if (!activoId) return;

    let canalActivo = true;
    const canalViaje = supabase
      .channel(`viaje_activo_conductor_${activoId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "viajes",
          filter: `id=eq.${activoId}`,
        },
        (payload) => {
          if (canalActivo) void aplicar(payload.new as ViajeConductor);
        }
      )
      .subscribe((estadoCanal) => {
        if (canalActivo && estadoCanal === "SUBSCRIBED") void recargar();
      });

    return () => {
      canalActivo = false;
      void supabase.removeChannel(canalViaje);
    };
  }, [activoId, aplicar, recargar]);

  // 2.4 Si la carrera desaparece, se revisa si fue porque el pasajero la canceló
  useEffect(() => {
    const anterior = viajeSeguido.current;
    viajeSeguido.current = activoId;
    if (!anterior || anterior === activoId) return;

    const avisarSiCancelo = async () => {
      const { data } = await supabase.from("viajes").select("estado").eq("id", anterior).maybeSingle();
      if (data?.estado !== "cancelado_pasajero") return;
      Alert.alert("Viaje cancelado", "El pasajero ha cancelado la solicitud de viaje.", [
        { text: "Entendido", onPress: () => router.replace("/conductor/solicitudes") },
      ]);
    };
    void avisarSiCancelo();
  }, [activoId]);

  // 2.5 Telemetría GPS en tiempo real (primer y segundo plano con Foreground Service)
  //     Depende de la carrera vigente, no de lo que se esté mostrando en pantalla.
  useEffect(() => {
    if (!userId || !activoId) return;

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
  }, [userId, activoId]);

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
        await aplicar(finalizado);
      } else {
        const resultado = await conductorService.cambiarEstadoViaje(viaje.id, accion.siguiente);
        await aplicar({ ...viaje, estado: resultado.estado_nuevo as ViajeConductor["estado"] });
      }
    } catch (error) {
      console.error("Error al avanzar la etapa del viaje:", error);
      Alert.alert("No se pudo actualizar el viaje", mensajeDeError(error, "Inténtalo de nuevo."));
      void recargar(); // consulta el estado real antes de permitir otro intento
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
      await quitar(viaje.id);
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

  if (!viaje) {
    // ESTADO: no se pudo consultar (no se afirma que no haya viaje)
    if (estado === "error") {
      return <VistaErrorViajeConductor styles={styles} colores={c} onReintentar={() => void recargar()} />;
    }
    // ESTADO: cargando
    if (estado === "cargando" || consultando) {
      return <VistaCargaViajeConductor styles={styles} colores={c} />;
    }
    // ESTADO: consulta válida sin viaje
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
              await quitar(viaje.id);
              void recargar();
              // Si además hay una carrera vigente, se queda aquí para continuarla
              if (!activoId) {
                void detenerRastreoSegundoPlano();
                router.replace("/conductor/solicitudes");
              }
            } catch (error) {
              Alert.alert("Cobro pendiente", mensajeDeError(error, "Inténtalo nuevamente."));
              void recargar();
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
      <CabeceraConductor titulo="Viaje activo" mostrarAtras compacta />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {desactualizado && (
          <AvisoViajeDesactualizado styles={styles} onReintentar={() => void recargar()} />
        )}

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
