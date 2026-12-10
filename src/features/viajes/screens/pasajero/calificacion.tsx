import { CabeceraFlujoViaje } from "@/features/viajes/components/CabeceraFlujoViaje";
import { DatosConductorPasajero } from "@/features/viajes/components/DatosConductorPasajero";
import { EstadoRecuperacionViaje } from "@/features/viajes/components/EstadoRecuperacionViaje";
import { useClaveViaje, useSeguimientoViaje, useViaje } from "@/features/viajes/context/ViajeContext";
import { DetallePagoViaje } from "@/features/viajes/components/DetallePagoViaje";
import { obtenerResumenPago } from "@/features/viajes/utils/pagoViajePasajero";
import { useViajeStore } from "@/features/viajes/store/viajeStore";
import { crearLugarViaje, horasRegistradasViaje, type ViajePasajero } from "@/features/viajes/utils/viajePasajero";
import { calificando, crearControlCalificacion, MAX_COMENTARIO_CALIFICACION } from "@/features/viajes/utils/calificacionViaje";
import { useConductorViaje } from "@/features/viajes/hooks/use-conductor-viaje";
import { useUserId } from "@/features/autenticacion/hooks/useAuth";
import { useAuthStore } from "@/features/autenticacion/store/authStore";
import { viajeService } from "@/features/viajes/services/viajeService";
import { formatearFechaHora, formatearSoles } from "@/shared/utils/formato";
import { BotonPrincipal } from "@/shared/components/ui";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { Ionicons } from "@expo/vector-icons";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const COLOR_ESTRELLA = "#F5B301";

const ETIQUETAS: {
  id: string;
  texto: string;
  icono: keyof typeof Ionicons.glyphMap;
}[] = [
    { id: "puntual", texto: "Puntual", icono: "time-outline" },
    { id: "amable", texto: "Amable", icono: "happy-outline" },
    { id: "seguro", texto: "Conducción segura", icono: "shield-checkmark-outline" },
    { id: "limpio", texto: "Vehículo limpio", icono: "sparkles-outline" },
    { id: "ruta", texto: "Buena ruta", icono: "map-outline" },
  ];

const TEXTO_CALIFICACION = [
  "",
  "Muy malo",
  "Malo",
  "Regular",
  "Bueno",
  "¡Excelente!",
];

function Estrellas({
  valor,
  tamano,
  colorInactivo = "#D1D5DB",
  onCambiar,
}: {
  valor: number;
  tamano: number;
  colorInactivo?: string;
  onCambiar?: (estrellas: number) => void;
}) {
  return (
    <View style={styles.estrellas}>
      {[1, 2, 3, 4, 5].map((numero) => (
        <Pressable
          key={numero}
          disabled={!onCambiar}
          onPress={() => onCambiar?.(numero)}
          hitSlop={6}
        >
          <Ionicons
            name={numero <= valor ? "star" : "star-outline"}
            size={tamano}
            color={numero <= valor ? COLOR_ESTRELLA : colorInactivo}
          />
        </Pressable>
      ))}
    </View>
  );
}

export default function PantallaCalificacion() {
  const clave = useClaveViaje();
  const userId = useUserId();
  const viaje = useViajeStore((s) => s.viajeActivo);
  if (!viaje || viaje.estado !== "finalizado" || viaje.pasajero_id !== userId) return <EstadoRecuperacionViaje />;

  return <CalificacionViaje key={`${clave}:${viaje.conductor_id ?? ""}`} viaje={viaje} />;
}

function CalificacionViaje({ viaje }: { viaje: ViajePasajero }) {
  const { colores } = useAltokkeTheme();
  const { registrarViaje, limpiarViaje, versionCuenta } = useViaje();
  const { conexionViaje } = useSeguimientoViaje();
  const insets = useSafeAreaInsets();
  const [control] = useState(() => crearControlCalificacion(viaje.conductor_id ? {
    viajeId: viaje.id, autorId: viaje.pasajero_id, receptorId: viaje.conductor_id,
  } : null, viajeService, () => {
    const actual = useViajeStore.getState();
    const sesion = useAuthStore.getState();
    return actual.versionCuenta === versionCuenta && sesion.userId === viaje.pasajero_id &&
      actual.usuarioId === viaje.pasajero_id && actual.viajeActivo?.id === viaje.id &&
      actual.viajeActivo.estado === "finalizado" && actual.viajeActivo.conductor_id === viaje.conductor_id;
  }));
  const { estado, borrador } = useSyncExternalStore(control.suscribir, control.obtenerVista, control.obtenerVista);
  const { puntuacion: estrellas, comentario, etiquetas } = borrador;
  useLayoutEffect(() => {
    control.iniciar();
    return control.detener;
  }, [control]);
  const consultaConductor = useConductorViaje(viaje);
  const pago = obtenerResumenPago(viaje);
  const { fin } = horasRegistradasViaje(viaje);
  const confirmada = estado.tipo === "registrada" || estado.tipo === "existente" ? estado : null;
  const ocupada = calificando(estado);
  const formularioBloqueado = ocupada || estado.tipo === "noDisponible" || estado.tipo === "saliendo";
  const envioBloqueado = formularioBloqueado || (estado.tipo !== "incierta" && estrellas === 0);
  const mensaje = estado.tipo === "rechazada" ? "No se pudo guardar la calificación. Puedes volver a intentarlo."
    : estado.tipo === "incierta" ? "No pudimos verificar si ya hay una calificación. Consulta antes de enviarla."
    : estado.tipo === "sinRegistro" ? "No encontramos una calificación guardada. Puedes enviarla."
    : estado.tipo === "noDisponible" ? "No hay un conductor asociado para calificar este viaje." : null;

  const alternarEtiqueta = (id: string) => {
    control.editar((anterior) => ({
      ...anterior,
      etiquetas: anterior.etiquetas.includes(id) ? anterior.etiquetas.filter((etiqueta) => etiqueta !== id)
        : [...anterior.etiquetas, id],
    }));
  };

  const salir = () => control.salir((calificacion) => {
    const actual = useViajeStore.getState().viajeActivo;
    if (!actual) return;
    const ultimoPago = obtenerResumenPago(actual);
    registrarViaje(actual.id, versionCuenta, {
      origen: actual.origen_texto,
      destino: actual.destino_texto,
      lugarDestino: crearLugarViaje(`destino-viaje-${actual.id}`, actual.destino_texto, actual.destino_lat, actual.destino_lng),
      tarifa: actual.tarifa_final ?? actual.tarifa_estimada,
      pago: ultimoPago,
      ...horasRegistradasViaje(actual),
      estado: "completado",
      calificacion,
    });
    limpiarViaje(actual.id, versionCuenta);
  });

  return (
    <KeyboardAvoidingView
      style={[styles.pantalla, { backgroundColor: colores.fondo }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.contenido}
      >
        <CabeceraFlujoViaje
          titulo="Califica tu viaje"
          subtitulo="Cuéntanos cómo fue tu experiencia"
          mostrarRegreso={false}
        />
        <EstadoRecuperacionViaje enContenido />
        {conexionViaje === "interrumpido" && (
          <Text accessibilityRole="button" style={{ color: colores.error }} onPress={() => {
            void useViajeStore.getState().conciliarViajeActivo(viaje.id, versionCuenta);
          }}>
            Mostramos el último estado del pago. Consultar de nuevo
          </Text>
        )}

        {/* Viaje finalizado */}
        <View
          style={[
            styles.finalizado,
            {
              backgroundColor: colores.superficie,
              borderColor: colores.linea,
            },
          ]}
        >
          <Ionicons
            name="checkmark-circle"
            size={34}
            color={colores.exitoTexto}
          />
          <View style={styles.finalizadoTextos}>
            <Text
              style={[styles.finalizadoTitulo, { color: colores.texto }]}
            >
              Viaje finalizado
            </Text>
            <Text style={[styles.detalle, { color: colores.secundario }]}>
              Gracias por viajar con Altokke
            </Text>
          </View>
          <View style={styles.finalizadoFecha}>
            <Text
              style={[
                styles.insignia,
                {
                  backgroundColor: colores.exitoFondo,
                  color: colores.exitoTexto,
                },
              ]}
            >
              Completado
            </Text>
            {fin && (
              <Text style={[styles.detalle, { color: colores.secundario }]}>
                {formatearFechaHora(fin)}
              </Text>
            )}
          </View>
        </View>

        {confirmada ? (
          <View style={styles.gracias}>
            <View
              style={[
                styles.graciasIcono,
                { backgroundColor: colores.exitoFondo },
              ]}
            >
              <Ionicons name="heart" size={40} color={colores.exitoTexto} />
            </View>
            <Text style={[styles.graciasTitulo, { color: colores.texto }]}>
              {estado.tipo === "registrada" ? "¡Gracias por calificar!" : "Ya calificaste este viaje"}
            </Text>
            <Text style={[styles.graciasTexto, { color: colores.secundario }]}>
              {estado.tipo === "registrada" ? "Tu opinión ayuda a mejorar Altokke." : "Esta es tu calificación registrada."}
            </Text>
            <Estrellas
              valor={confirmada.calificacion.puntuacion}
              tamano={30}
              colorInactivo={colores.linea}
            />
          </View>
        ) : null}

        {/* Resumen del viaje */}
        <Text style={[styles.seccion, { color: colores.texto }]}>
          Resumen del viaje
        </Text>
        <View
          style={[
            styles.tarjetaResumen,
            {
              backgroundColor: colores.campo,
              borderColor: colores.linea,
            },
          ]}
        >
          <View style={styles.recorrido}>
            <View style={styles.filaLugar}>
              <Ionicons
                name="radio-button-on"
                size={18}
                color={colores.exitoTexto}
              />
              <Text
                style={[styles.lugar, { color: colores.texto }]}
                numberOfLines={1}
              >
                {viaje.origen_texto}
              </Text>
            </View>
            <View style={styles.filaLugar}>
              <Ionicons
                name="location-sharp"
                size={18}
                color={colores.error}
              />
              <Text
                style={[styles.lugar, { color: colores.texto }]}
                numberOfLines={1}
              >
                {viaje.destino_texto}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.tarifaFinal,
              { borderLeftColor: colores.linea },
            ]}
          >
            <Ionicons
              name="cash-outline"
              size={20}
              color={colores.exitoTexto}
            />
            <Text
              style={[styles.tarifaValor, { color: colores.texto }]}
            >
              {formatearSoles(pago.tarifa)}
            </Text>
            <Text style={[styles.detalle, { color: colores.secundario }]}>
              {pago.tarifaAcordada ? "Tarifa acordada" : "Tarifa estimada"}
            </Text>
          </View>
        </View>

        <DetallePagoViaje pago={pago} />

        {!confirmada && (
          <>
            <Text style={[styles.seccion, { color: colores.texto }]}>
              Tu conductor
            </Text>
            <DatosConductorPasajero consulta={consultaConductor} />

            {/* Calificación */}
            <Text style={[styles.pregunta, { color: colores.texto }]}>
              ¿Cómo fue tu viaje?
            </Text>
            <Text style={[styles.detalle, { color: colores.secundario }]}>
              Tu opinión ayuda a mejorar Altokke
            </Text>

            <View style={styles.calificar}>
              <Estrellas
                valor={estrellas}
                tamano={40}
                colorInactivo={colores.progresoInactivo}
                onCambiar={formularioBloqueado ? undefined : (puntuacion) => control.editar((actual) => ({ ...actual, puntuacion }))}
              />
              <Text
                style={[
                  styles.textoCalificacion,
                  { color: colores.secundario },
                ]}
              >
                {TEXTO_CALIFICACION[estrellas] || "Toca una estrella"}
              </Text>
            </View>

            <View style={styles.etiquetas}>
              {ETIQUETAS.map((etiqueta) => {
                const activa = etiquetas.includes(etiqueta.id);

                return (
                  <Pressable
                    key={etiqueta.id}
                    onPress={() => alternarEtiqueta(etiqueta.id)}
                    disabled={formularioBloqueado}
                    style={[
                      styles.etiqueta,
                      {
                        backgroundColor: activa
                          ? colores.primario
                          : colores.campo,
                        borderColor: activa
                          ? colores.primario
                          : colores.linea,
                      },
                    ]}
                  >
                    <Ionicons
                      name={etiqueta.icono}
                      size={16}
                      color={
                        activa
                          ? colores.textoBoton
                          : colores.secundario
                      }
                    />
                    <Text
                      style={[
                        styles.etiquetaTexto,
                        {
                          color: activa
                            ? colores.textoBoton
                            : colores.texto,
                        },
                      ]}
                    >
                      {etiqueta.texto}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Comentario */}
            <Text style={[styles.seccion, { color: colores.texto }]}>
              Deja un comentario (opcional)
            </Text>
            <View
              style={[
                styles.comentario,
                {
                  backgroundColor: colores.campo,
                  borderColor: colores.linea,
                },
              ]}
            >
              <TextInput
                value={comentario}
                onChangeText={(texto) => control.editar((actual) => ({ ...actual, comentario: texto }))}
                placeholder="Cuéntanos cómo fue tu viaje..."
                placeholderTextColor={colores.secundario}
                multiline
                editable={!formularioBloqueado}
                maxLength={MAX_COMENTARIO_CALIFICACION}
                style={[styles.comentarioInput, { color: colores.texto }]}
              />
              <Text style={[styles.contador, { color: colores.secundario }]}>
                {comentario.length}/{MAX_COMENTARIO_CALIFICACION}
              </Text>
            </View>
            {mensaje && (
              <Text accessibilityRole="alert" style={{ color: colores.texto }}>{mensaje}</Text>
            )}
          </>
        )}
      </ScrollView>

      <View
        style={[
          styles.pie,
          {
            borderTopColor: colores.linea,
            backgroundColor: colores.superficie,
            paddingBottom: Math.max(insets.bottom, 14),
          },
        ]}
      >
        {confirmada ? (
          <BotonPrincipal titulo="Volver al inicio" onPress={salir} />
        ) : (
          <>
            <Pressable
              onPress={() => {
                if (estado.tipo === "incierta") void control.verificar();
                else void control.enviar();
              }}
              disabled={envioBloqueado}
              style={({ pressed }) => [
                styles.botonEnviar,
                {
                  backgroundColor:
                    envioBloqueado
                      ? colores.progresoInactivo
                      : colores.primario,
                },
                pressed && { backgroundColor: colores.primarioPresionado },
              ]}
            >
              {ocupada ? <ActivityIndicator color={colores.textoBoton} /> : (
                <Ionicons name="paper-plane" size={20} color={colores.textoBoton} />
              )}
              <Text
                style={[
                  styles.botonEnviarTexto,
                  { color: colores.textoBoton },
                ]}
              >
                {estado.tipo === "enviando" ? "Enviando calificación…" : estado.tipo === "verificando"
                  ? "Verificando calificación…" : estado.tipo === "incierta" ? "Verificar calificación" : "Enviar calificación"}
              </Text>
            </Pressable>

            <Pressable onPress={salir} disabled={ocupada || estado.tipo === "saliendo"} hitSlop={8}>
              <Text style={[styles.omitir, { color: colores.secundario }]}>
                {estado.tipo === "incierta" ? "Volver al inicio" : "Omitir"}
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
  },

  contenido: {
    paddingBottom: 20,
  },

  finalizado: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 16,
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
  },

  finalizadoTextos: {
    flex: 1,
  },

  finalizadoTitulo: {
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: -0.3,
  },

  finalizadoFecha: {
    alignItems: "flex-end",
    gap: 2,
  },

  insignia: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    fontSize: 11,
    fontWeight: "700",
    overflow: "hidden",
  },

  detalle: {
    fontSize: 12,
  },

  seccion: {
    marginTop: 18,
    marginBottom: 8,
    marginHorizontal: 16,
    fontSize: 14,
    fontWeight: "800",
  },

  tarjetaResumen: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
  },

  recorrido: {
    flex: 1,
    gap: 16,
  },

  filaLugar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  lugar: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
  },

  tarifaFinal: {
    alignItems: "center",
    gap: 2,
    paddingLeft: 12,
    borderLeftWidth: 1,
  },

  tarifaValor: {
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.5,
  },

  pregunta: {
    marginTop: 20,
    marginHorizontal: 16,
    fontSize: 18,
    fontWeight: "800",
  },

  calificar: {
    alignItems: "center",
    gap: 12,
    marginTop: 22,
    marginBottom: 8,
  },

  estrellas: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },

  textoCalificacion: {
    fontSize: 14,
    fontWeight: "700",
  },

  etiquetas: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 10,
    marginTop: 18,
    marginHorizontal: 16,
  },

  etiqueta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
  },

  etiquetaTexto: {
    fontSize: 13,
    fontWeight: "600",
  },

  comentario: {
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
  },

  comentarioInput: {
    minHeight: 90,
    fontSize: 14,
    lineHeight: 21,
    textAlignVertical: "top",
  },

  contador: {
    alignSelf: "flex-end",
    fontSize: 11,
  },

  gracias: {
    alignItems: "center",
    gap: 8,
    marginTop: 40,
    marginHorizontal: 24,
  },

  graciasIcono: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
  },

  graciasTitulo: {
    fontSize: 24,
    fontWeight: "800",
  },

  graciasTexto: {
    marginBottom: 6,
    fontSize: 14,
  },

  pie: {
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },

  botonEnviar: {
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 999,
  },

  botonEnviarTexto: {
    fontSize: 16,
    fontWeight: "700",
  },

  omitir: {
    textAlign: "center",
    fontSize: 14,
    fontWeight: "600",
  },
});
