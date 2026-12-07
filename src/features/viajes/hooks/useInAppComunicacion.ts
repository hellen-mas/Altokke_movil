import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { useIsFocused } from "@react-navigation/native";
import { useUserId } from "@/features/autenticacion/hooks/useAuth";
import { useAuthStore } from "@/features/autenticacion/store/authStore";
import { useHaptics } from "@/shared/hooks/useHaptics";
import {
  comunicacionViajeService,
  QUICK_REPLIES_CONDUCTOR,
  QUICK_REPLIES_PASAJERO,
} from "@/features/viajes/services/comunicacionViajeService";
import { useViajeStore } from "@/features/viajes/store/viajeStore";
import { asignacionChat, type ContextoChat } from "../utils/chatViaje";
import { crearConversacionChat } from "../utils/conversacionChat";
import { escribirConductor } from "../utils/contacto";
import type { ViajePasajero } from "../utils/viajePasajero";

export function useAperturaChatPasajero(viaje: ViajePasajero | null) {
  const usuarioId = useUserId();
  const enfocada = useIsFocused();
  const verificando = useViajeStore((s) => s.asignacionPorVerificar);
  const [abierta, setAbierta] = useState<string | null>(null);
  const asignacion = viaje && usuarioId ? asignacionChat(viaje, {
    viajeId: viaje.id, usuarioId, rol: "pasajero",
  }) : null;

  const claveAsignacion = viaje && asignacion ? JSON.stringify([viaje.id, usuarioId, asignacion]) : null;

  if (abierta && (!enfocada || abierta !== claveAsignacion)) setAbierta(null);

  return {
    abrir: () => escribirConductor(undefined,
      enfocada && claveAsignacion && !verificando ? () => setAbierta(claveAsignacion) : undefined,
      verificando ? "Estamos verificando la asignación del conductor." :
        viaje?.conductor_id ? "El chat requiere una asignación vigente del conductor." : undefined),
    onCerrar: () => setAbierta(null),
    visible: Boolean(enfocada && asignacion && abierta === claveAsignacion),
    viajeId: asignacion ? viaje?.id ?? null : null,
    verificando,
    usuarioActualId: usuarioId,
    interlocutorId: asignacion?.interlocutorId,
    aceptadoEn: asignacion?.aceptadoEn,
  };
}

export function useInAppComunicacion(contexto: ContextoChat, visible: boolean) {
  const { impactoLigero, alertaNuevaSolicitud } = useHaptics();
  const [chat] = useState(() => crearConversacionChat(contexto, comunicacionViajeService, () => {
    const cuenta = useAuthStore.getState();
    if (cuenta.userId !== contexto.usuarioId || cuenta.userRole !== contexto.rol) return false;
    const viaje = useViajeStore.getState();
    return contexto.rol === "conductor" || asignacionChat(viaje.viajeActivo, contexto) !== null;
  }, (mensaje) => {
    alertaNuevaSolicitud();
    if (mensaje.tipo === "quick_reply" && typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        const voz = new SpeechSynthesisUtterance(mensaje.contenido);
        voz.lang = "es-PE";
        window.speechSynthesis.speak(voz);
      } catch (error) {
        console.warn("Aviso al sintetizar voz:", error);
      }
    }
  }));
  const estado = useSyncExternalStore(chat.suscribir, chat.obtenerEstado, chat.obtenerEstado);

  useLayoutEffect(() => {
    chat.montar();
    const retirarCuenta = useAuthStore.subscribe((cuenta, anterior) => {
      if (cuenta.userId !== anterior.userId || cuenta.userRole !== anterior.userRole) chat.invalidar();
    });
    const retirarViaje = contexto.rol === "pasajero" ? useViajeStore.subscribe((actual, anterior) => {
      if (actual.viajeActivo !== anterior.viajeActivo && !asignacionChat(actual.viajeActivo, contexto)) {
        chat.invalidar();
      }
    }) : undefined;
    return () => {
      retirarCuenta();
      retirarViaje?.();
      chat.desmontar();
    };
  }, [chat, contexto]);

  useLayoutEffect(() => {
    if (visible) chat.abrir();
    return chat.ocultar;
  }, [chat, visible]);

  const puedeEnviar = () => contexto.rol === "conductor" || !useViajeStore.getState().asignacionPorVerificar;

  return {
    ...estado,
    quickRepliesDisponibles: contexto.rol === "conductor" ? QUICK_REPLIES_CONDUCTOR : QUICK_REPLIES_PASAJERO,
    cambiarBorrador: chat.cambiarBorrador,
    enviarTexto: () => { if (puedeEnviar()) void chat.enviar("texto", undefined, impactoLigero); },
    enviarQuickReply: (texto: string) => { if (puedeEnviar()) void chat.enviar("quick_reply", texto, impactoLigero); },
    recargar: chat.recargar,
    reintentarLectura: chat.reintentarLectura,
    habilitarEnvio: chat.habilitarEnvio,
  };
}
