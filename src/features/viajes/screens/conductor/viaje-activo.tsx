import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { supabase } from "@/shared/api/supabase";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { AvisoGps } from "@/features/conductores/components/AvisoGps";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { useViajeConductor } from "@/features/conductores/hooks/use-viaje-conductor";
import { conductorService } from "@/features/conductores/services/conductorService";
import type { ViajeConductor } from "@/features/conductores/utils/recuperacionViaje";
import { useTemaConductor } from "@/features/conductores/theme/temaConductor";
import { ModalCancelarViaje } from "@/features/viajes/components/ModalCancelarViaje";
import { ModalChatInApp } from "@/features/viajes/components/ModalChatInApp";
import { viajeService } from "@/features/viajes/services/viajeService";
import { puntoValido } from "@/features/viajes/utils/navegacionConductor";
import { puedeCancelarViaje } from "@/features/viajes/utils/operacionesViajePasajero";
import { crearCerrojo, mensajeParaConductor } from "@/features/viajes/utils/solicitudesConductor";
import { formatearSoles } from "@/shared/utils/formato";
import { crearEstilos } from "./viaje-activo.styles";
import {
  ACCION_POR_ESTADO,
  AccionesViajeConductor,
  AvisoViajeDesactualizado,
  BarraCarreraConductor,
  CabeceraYMapaViajeConductor,
  DetallesViajeConductor,
  TITULO_POR_ESTADO,
  VistaCargaViajeConductor,
  VistaErrorViajeConductor,
  VistaSinViajeConductor,
} from "./viaje-activo.componentes";

// Columnas del "vuelto inteligente" (migración de Juan); aún no están en los tipos generados
type DatosVuelto = { paga_con?: number | null; vuelto_estimado?: number | null };

/** Texto en español para un error de JavaScript o de Supabase (que NO es instancia de Error) */
function mensajeDeError(error: unknown, porDefecto: string): string {
  return mensajeParaConductor((error as { message?: string } | null)?.message, porDefecto);
}

export default function ViajeActivoConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const { userId } = useAuth();
  const { panel } = useLocalSearchParams<{ panel?: string }>();
  const { estado, activo, cobroPendiente, desactualizado, consultando, recargar, aplicar, quitar, cambiarEtapa } =
    useViajeConductor();
  // La carrera vigente va primero; "panel=cobro" abre el cobro si además hay una carrera
  const viaje = panel === "cobro" && cobroPendiente ? cobroPendiente : activo ?? cobroPendiente;
  const activoId = activo?.id ?? null;
  const viajeSeguido = useRef<string | null>(null);
  const [pasajeroCargado, setPasajeroCargado] = useState<{ viajeId: string; nombre: string | null; foto: string | null; fallo: boolean } | null>(null);
  const [intentoPasajero, setIntentoPasajero] = useState(0);
  const [avanzando, setAvanzando] = useState(false);
  const [confirmandoCobro, setConfirmandoCobro] = useState(false);
  // Un solo cerrojo: avance y cobro no se ejecutan dos veces ni a la vez
  const [cerrojo] = useState(crearCerrojo);
  // Acción cuyo resultado no se pudo confirmar: se bloquea hasta verificarlo
  const [sinVerificar, setSinVerificar] = useState<{ viajeId: string; estado: string | null } | null>(null);
  const porVerificar = Boolean(viaje && sinVerificar?.viajeId === viaje.id && sinVerificar.estado === viaje.estado);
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

  // 2. Nombre del pasajero. Si la consulta falla se avisa y se puede reintentar; el viaje sigue igual.
  //    Se guarda junto con el id del viaje: así nunca se muestra el nombre de un viaje anterior.
  const viajeId = viaje?.id ?? null;
  useEffect(() => {
    if (!viajeId) return;
    let activo = true;
    conductorService.obtenerPasajeroViaje(viajeId).then(
      (pasajero) => {
        if (activo) setPasajeroCargado({ viajeId, nombre: pasajero?.nombreCompleto || null, foto: pasajero?.fotoUrl ?? null, fallo: false });
      },
      () => {
        if (activo) setPasajeroCargado({ viajeId, nombre: null, foto: null, fallo: true });
      }
    );
    return () => {
      activo = false;
    };
  }, [viajeId, intentoPasajero]);
  const nombrePasajero = pasajeroCargado?.viajeId === viajeId ? pasajeroCargado.nombre : null;
  const falloPasajero = pasajeroCargado?.viajeId === viajeId && pasajeroCargado.fallo;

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

  // 3. Avanzar a la siguiente etapa con los RPC
  // Consulta cómo quedó realmente el viaje. null = no se pudo saber.
  const verificarViaje = async (id: string) => {
    const real = await conductorService.obtenerViaje(id).catch(() => null);
    if (real) {
      setSinVerificar(null);
      await aplicar(real);
    }
    return real;
  };

  const dejarPorVerificar = (id: string, estadoViaje: string | null) => {
    setSinVerificar({ viajeId: id, estado: estadoViaje });
    Alert.alert("No pudimos verificar el estado del viaje", "Revisa tu conexión y toca Reintentar.");
  };

  const ejecutarAvance = async () => {
    if (!viaje) return;
    const accion = ACCION_POR_ESTADO[viaje.estado ?? ""];
    if (!accion || !cerrojo.tomar()) return;

    setAvanzando(true);
    try {
      if (accion.siguiente === "finalizado") {
        // La tarifa final la fija el servidor; aquí no se envía ningún monto
        const finalizado = await viajeService.finalizarViaje(viaje.id);
        await aplicar(finalizado);
      } else {
        const resultado = await conductorService.cambiarEstadoViaje(viaje.id, accion.siguiente);
        await cambiarEtapa(viaje.id, resultado.estado_nuevo as ViajeConductor["estado"]);
        void recargar(); // trae la hora que puso el servidor (la usa el tiempo de espera)
      }
    } catch (error) {
      console.error("Error al avanzar la etapa del viaje:", error);
      // Pudo fallar solo la respuesta: se consulta el estado real antes de permitir otro intento
      const real = await verificarViaje(viaje.id);
      if (!real) {
        dejarPorVerificar(viaje.id, viaje.estado);
      } else if (real.estado !== accion.siguiente) {
        Alert.alert("No se pudo actualizar el viaje", mensajeDeError(error, "Inténtalo de nuevo."));
      }
    } finally {
      cerrojo.soltar();
      setAvanzando(false);
    }
  };

  const avanzarEtapa = () => {
    if (!viaje || avanzando || porVerificar) return;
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
  const puedeCancelar = puedeCancelarViaje(viaje?.estado);

  const confirmarCancelacionConductor = async (motivo: string) => {
    if (!viaje || cancelando) return;
    if (!motivo.trim()) {
      Alert.alert("Motivo requerido", "Debes seleccionar un motivo de cancelación.");
      return;
    }
    setCancelando(true);
    try {
      const resultado = await conductorService.cancelarViajeConductor(viaje.id, motivo.trim());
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

  // Solo se llega aquí cuando el servidor confirmó que el pago quedó recibido
  const cerrarCobro = async (id: string) => {
    await quitar(id);
    void recargar();
    // Si además hay una carrera vigente, se queda aquí para continuarla
    if (!activoId) router.replace("/conductor/solicitudes");
    Alert.alert("Cobro registrado", "El pago quedó confirmado.");
  };

  const registrarCobro = async () => {
    if (!cerrojo.tomar()) return;
    setConfirmandoCobro(true);
    try {
      await viajeService.confirmarPagoViaje(viaje.id);
      await cerrarCobro(viaje.id);
    } catch (error) {
      const real = await verificarViaje(viaje.id);
      if (!real) {
        dejarPorVerificar(viaje.id, viaje.estado);
      } else if (real.pago_estado === "recibido") {
        await cerrarCobro(viaje.id);
      } else {
        Alert.alert("Cobro pendiente", mensajeDeError(error, "Inténtalo nuevamente."));
      }
    } finally {
      cerrojo.soltar();
      setConfirmandoCobro(false);
    }
  };

  const confirmarCobro = () => {
    if (confirmandoCobro || porVerificar) return;
    Alert.alert(
      "Confirmar cobro",
      `¿Recibiste ${formatearSoles(montoCobro)} por el medio indicado (${metodoPago})?`,
      [
        { text: "Todavía no", style: "cancel" },
        { text: "Sí, recibido", onPress: () => void registrarCobro() },
      ]
    );
  };

  return (
    <View style={styles.pantalla}>
      <CabeceraConductor titulo="Viaje activo" mostrarAtras compacta />

      {viaje.estado !== "finalizado" && (
        <BarraCarreraConductor
          styles={styles}
          estadoViaje={viaje.estado ?? ""}
          viajeId={viaje.id}
          recogida={puntoValido(viaje.origen_lat, viaje.origen_lng)}
          destino={puntoValido(viaje.destino_lat, viaje.destino_lng)}
          esperandoDesde={viaje.actualizado_en}
        />
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {activoId && <AvisoGps />}

        {desactualizado && (
          <AvisoViajeDesactualizado styles={styles} onReintentar={() => void recargar()} />
        )}

        <CabeceraYMapaViajeConductor
          styles={styles}
          encabezado={encabezado}
          estadoViaje={viaje.estado ?? ""}
          viajeId={viaje.id}
          origenLat={viaje.origen_lat}
          origenLng={viaje.origen_lng}
          destinoLat={viaje.destino_lat}
          destinoLng={viaje.destino_lng}
        />

        {falloPasajero && (
          <AvisoViajeDesactualizado
            styles={styles}
            texto="No pudimos cargar los datos del pasajero. Toca para reintentar."
            onReintentar={() => setIntentoPasajero((n) => n + 1)}
          />
        )}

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

        {porVerificar && (
          <AvisoViajeDesactualizado
            styles={styles}
            texto="No pudimos verificar el estado del viaje. Toca para reintentar."
            onReintentar={async () => {
              // Si sigue sin poder consultar, vuelve a avisar: el toque nunca queda sin respuesta
              if (!(await verificarViaje(viaje.id))) dejarPorVerificar(viaje.id, viaje.estado);
            }}
          />
        )}

        <AccionesViajeConductor
          styles={styles}
          colores={c}
          accion={accion}
          avanzando={avanzando}
          confirmandoCobro={confirmandoCobro}
          bloqueado={porVerificar}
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
