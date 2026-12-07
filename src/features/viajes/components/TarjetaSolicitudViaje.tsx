import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import type { SolicitudViajeItem } from "../hooks/use-solicitudes-conductor";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { type ColoresConductor, useTemaConductor } from "@/features/conductores/theme/temaConductor";
import { formatearSoles } from "@/shared/utils/formato";
import { contraofertaService } from "@/features/viajes/services/contraofertaService";
import { notificarEventoPush } from "@/features/viajes/services/pushNotificacionHelper";
import { crearCerrojo } from "@/features/viajes/utils/solicitudesConductor";

//Se reexporta para que quien use la tarjeta pueda usar el tipo de dato de la solicitud de viaje desde aqui
export type { SolicitudViajeItem }

export interface TarjetaSolicitudViajeProps {
  solicitud: SolicitudViajeItem;
  onAceptar: (viajeId: string) => Promise<void> | void;
  onRechazar: (viajeId: string) => void;
  aceptando?: boolean;
  /** Hay otra aceptación en curso: no se permite tocar nada en esta tarjeta */
  bloqueada?: boolean;
}

//Hace cuanto se creó la solicitud de viaje "ahora", "hace ... minutos", etc.

function tiempoTranscurrido(fechaCreacion: string): string {
    const minutos = Math.floor((Date.now() - new Date(fechaCreacion).getTime()) / 60000);
    if (!Number.isFinite(minutos) || minutos < 1) return "Ahora";
    return `Hace ${minutos} min`;
}


/** "efectivo" → "Efectivo"; si no viene, se asume efectivo */
function textoMetodoPago(metodo: string | null): string {
  if (!metodo) return "Efectivo";
  return metodo.charAt(0).toUpperCase() + metodo.slice(1);
}

/** Tarjeta de una solicitud de viaje para el conductor (HU-3.1) */
export function TarjetaSolicitudViaje({
  solicitud,
  onAceptar,
  onRechazar,
  aceptando = false,
  bloqueada = false,
}: TarjetaSolicitudViajeProps) {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);

  const [mostrarContraoferta, setMostrarContraoferta] = useState(false);
  const [tarifaOfertada, setTarifaOfertada] = useState<number>(() =>
    Math.round(solicitud.tarifaEstimada + 1)
  );
  const [enviandoOferta, setEnviandoOferta] = useState(false);
  const [ofertaEnviada, setOfertaEnviada] = useState<number | null>(null);
  const [cerrojoOferta] = useState(crearCerrojo);

  // Vuelve a dibujar la tarjeta cada 30 s para actualizar el "Hace X min"
  const [, setReloj] = useState(0);
  useEffect(() => {
    const intervalo = setInterval(() => setReloj((n) => n + 1), 30000);
    return () => clearInterval(intervalo);
  }, []);

  const enviarContraoferta = async () => {
    const validacion = contraofertaService.validarLimitesContraoferta(
      tarifaOfertada,
      solicitud.tarifaEstimada
    );

    if (!validacion.valido) {
      Alert.alert("Límite regulado", validacion.razon || "Tarifa no permitida");
      return;
    }

    if (!cerrojoOferta.tomar()) return;
    try {
      setEnviandoOferta(true);
      const res = await contraofertaService.crearContraoferta({
        viajeId: solicitud.id,
        tarifaOfertada,
      });

      if (res.success) {
        notificarEventoPush({
          evento: "contraoferta",
          viajeId: solicitud.id,
          mensaje: `Un conductor te propuso ${formatearSoles(tarifaOfertada)}`,
        });
        Alert.alert(
          "Contraoferta enviada",
          `Ofreciste ${formatearSoles(tarifaOfertada)}. El pasajero decidirá si acepta.`
        );
        setMostrarContraoferta(false);
        setOfertaEnviada(tarifaOfertada);
      } else {
        Alert.alert("Aviso", res.mensaje || "No se pudo registrar la contraoferta.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "No se pudo enviar la contraoferta.";
      Alert.alert("Error", msg);
    } finally {
      cerrojoOferta.soltar();
      setEnviandoOferta(false);
    }
  };

  const distancia =
    solicitud.distanciaKm != null ? `${solicitud.distanciaKm.toFixed(1)} km` : "—";

  return (
    <View style={styles.tarjeta}>
      {/* CABECERA */}
      <View style={styles.cabecera}>
        <View style={styles.cabeceraTextos}>
          <Text style={styles.subtitulo}>{tiempoTranscurrido(solicitud.creadoEn)}</Text>
        </View>
        <Text style={styles.tarifa}>{formatearSoles(solicitud.tarifaEstimada)}</Text>
      </View>



      {/* RECOGIDA */}
      <View style={styles.ubicacionFila}>
        <View style={[styles.iconoUbicacion, { backgroundColor: c.primarioSuave }]}>
          <Ionicons name="radio-button-on" size={16} color={c.primario} />
        </View>
        <View style={styles.ubicacionContenido}>
          <Text style={styles.ubicacionEtiqueta}>Recogida</Text>
          <Text style={styles.ubicacionValor} numberOfLines={2}>
            {solicitud.origenTexto}
          </Text>
        </View>
      </View>

      {/* DESTINO */}
      <View style={styles.ubicacionFila}>
        <View style={[styles.iconoUbicacion, { backgroundColor: c.superficieSuave }]}>
          <Ionicons name="location-outline" size={16} color={c.texto} />
        </View>
        <View style={styles.ubicacionContenido}>
          <Text style={styles.ubicacionEtiqueta}>Destino</Text>
          <Text style={styles.ubicacionValor} numberOfLines={2}>
            {solicitud.destinoTexto}
          </Text>
        </View>
      </View>

      {/* Datos del trayecto */}

      <View style={styles.datosFila}>
        <View style={styles.dato}>
          <Ionicons name="navigate-outline" size={16} color={c.primario} />
          <Text style={styles.datoTexto}>{distancia}</Text>
        </View>
        <View style={styles.dato}>
          <Ionicons name="cash-outline" size={16} color={c.primario} />
          <Text style={styles.datoTexto}>{solicitud.tipoServicio && (solicitud.tipoServicio === "express" ? "Express · " : "Normal · ")}{textoMetodoPago(solicitud.metodoPago)}</Text>
        </View>
      </View>

      {/* CONTRAOFERTA EXPANDIBLE */}
      {mostrarContraoferta && (
        <View style={styles.seccionContraoferta}>
          <Text style={styles.etiquetaContraoferta}>Proponer tarifa al pasajero:</Text>
          <View style={styles.stepperFila}>
            <Pressable
              style={styles.botonPaso}
              onPress={() => setTarifaOfertada((t) => Math.max(2.5, t - 0.5))}
            >
              <Ionicons name="remove" size={18} color={c.texto} />
            </Pressable>
            <Text style={styles.textoTarifaOfertada}>{formatearSoles(tarifaOfertada)}</Text>
            <Pressable
              style={styles.botonPaso}
              onPress={() => setTarifaOfertada((t) => t + 0.5)}
            >
              <Ionicons name="add" size={18} color={c.texto} />
            </Pressable>
            <Pressable
              style={[styles.botonEnviarOferta, enviandoOferta && { opacity: 0.6 }]}
              onPress={enviarContraoferta}
              disabled={enviandoOferta}
            >
              {enviandoOferta ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.botonEnviarOfertaTexto}>Enviar</Text>
              )}
            </Pressable>
          </View>
        </View>
      )}

      {ofertaEnviada != null && (
        <Text style={styles.avisoOferta}>
          Contraoferta enviada: {formatearSoles(ofertaEnviada)}. Esperando al pasajero.
        </Text>
      )}

      {/* BOTONES */}
      <View style={styles.botones}>
        <Pressable
          style={({ pressed }) => [
            styles.botonRechazar,
            pressed && { backgroundColor: c.superficieSuave },
          ]}
          onPress={() => onRechazar(solicitud.id)}
          disabled={aceptando || bloqueada || enviandoOferta}
        >
          <Ionicons name="close" size={18} color={c.texto} />
          <Text style={styles.botonRechazarTexto}>Rechazar</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.botonContraoferta,
            mostrarContraoferta && styles.botonContraofertaActivo,
            pressed && { opacity: 0.8 },
          ]}
          onPress={() => setMostrarContraoferta((v) => !v)}
          disabled={aceptando || bloqueada || enviandoOferta}
        >
          <Ionicons
            name="pricetag-outline"
            size={16}
            color={mostrarContraoferta ? "#FFFFFF" : c.primario}
          />
          <Text
            style={[
              styles.botonContraofertaTexto,
              mostrarContraoferta && { color: "#FFFFFF" },
            ]}
          >
            Ofertar
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.botonAceptar,
            pressed && { backgroundColor: c.primarioPresionado },
            aceptando && { opacity: 0.7 },
          ]}
          onPress={() => onAceptar(solicitud.id)}
          disabled={aceptando || bloqueada || enviandoOferta}
        >
          {aceptando ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Text style={styles.botonAceptarTexto}>Aceptar</Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const crearEstilos = (c: ColoresConductor) =>
  StyleSheet.create({
    tarjeta: {
      padding: 12,
      backgroundColor: c.superficie,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.borde,
      marginBottom: 8,
    },
    cabecera: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
    cabeceraTextos: { flex: 1 },
    subtitulo: { marginTop: 2, fontSize: 11, color: c.textoSec },
    tarifa: { fontSize: 22, fontWeight: "800", color: c.primario },
    ubicacionFila: { flexDirection: "row", alignItems: "center", marginBottom: 7 },
    iconoUbicacion: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 10,
    },
    ubicacionContenido: { flex: 1 },
    ubicacionEtiqueta: { fontSize: 10, color: c.textoSec, marginBottom: 2 },
    ubicacionValor: { fontSize: 15, fontWeight: "700", color: c.texto },
    datosFila: { flexDirection: "row", gap: 8, marginTop: 2 },
    dato: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 4,
    },
    datoTexto: { fontSize: 12, fontWeight: "700", color: c.texto },
    avisoOferta: { marginTop: 10, fontSize: 12, fontWeight: "700", color: c.primario },
    botones: { flexDirection: "row", gap: 8, marginTop: 12 },
    botonRechazar: {
      flex: 1,
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.borde,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      backgroundColor: c.fondo,
    },
    botonRechazarTexto: { fontSize: 13, fontWeight: "700", color: c.texto },
    botonContraoferta: {
      flex: 1.3,
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.primario,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      backgroundColor: c.superficie,
    },
    botonContraofertaActivo: {
      backgroundColor: c.primario,
    },
    botonContraofertaTexto: {
      fontSize: 12,
      fontWeight: "700",
      color: c.primario,
    },
    botonAceptar: {
      flex: 1.2,
      height: 48,
      borderRadius: 12,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      backgroundColor: c.primario,
    },
    botonAceptarTexto: { fontSize: 13, fontWeight: "800", color: "#FFFFFF" },
    seccionContraoferta: {
      marginTop: 12,
      padding: 12,
      borderRadius: 12,
      backgroundColor: c.fondo,
      borderWidth: 1,
      borderColor: c.borde,
      gap: 8,
    },
    etiquetaContraoferta: {
      fontSize: 12,
      fontWeight: "600",
      color: c.textoSec,
    },
    stepperFila: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    botonPaso: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: c.superficie,
      borderWidth: 1,
      borderColor: c.borde,
      alignItems: "center",
      justifyContent: "center",
    },
    textoTarifaOfertada: {
      fontSize: 16,
      fontWeight: "800",
      color: c.primario,
      minWidth: 70,
      textAlign: "center",
    },
    botonEnviarOferta: {
      flex: 1,
      height: 36,
      borderRadius: 10,
      backgroundColor: c.primario,
      alignItems: "center",
      justifyContent: "center",
      marginLeft: 4,
    },
    botonEnviarOfertaTexto: {
      color: "#FFFFFF",
      fontSize: 13,
      fontWeight: "700",
    },
  });
