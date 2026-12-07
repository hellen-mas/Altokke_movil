import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { useInAppComunicacion } from "@/features/viajes/hooks/useInAppComunicacion";
import { useUserId, useUserRole } from "@/features/autenticacion/hooks/useAuth";
import { idChat, instanteChat, textoChat, type ContextoChat } from "../utils/chatViaje";

export interface ModalChatInAppProps {
  visible: boolean;
  onCerrar: () => void;
  viajeId: string | null;
  usuarioActualId: string | null;
  rolUsuario: "conductor" | "pasajero";
  fotoParticipante?: string | null;
  interlocutorId?: string;
  aceptadoEn?: string | null;
  verificando?: boolean;
}

export function ModalChatInApp({
  visible, onCerrar, viajeId, usuarioActualId, rolUsuario, fotoParticipante, interlocutorId, aceptadoEn, verificando,
}: ModalChatInAppProps) {
  const cuenta = useUserId();
  const enfocada = useIsFocused();
  const rolActual = useUserRole();
  const contexto = useMemo<ContextoChat | null>(() =>
    idChat(viajeId) && idChat(usuarioActualId) && cuenta === usuarioActualId && rolActual === rolUsuario &&
    (rolUsuario === "conductor" || idChat(interlocutorId))
      ? { viajeId, usuarioId: usuarioActualId, rol: rolUsuario, interlocutorId, aceptadoEn } : null,
    [viajeId, usuarioActualId, cuenta, rolActual, rolUsuario, interlocutorId, aceptadoEn]);
  const clave = contexto ? JSON.stringify(contexto) : null;
  const [claveAbierta, setClaveAbierta] = useState<string | null>(null);

  if (!visible && claveAbierta !== null) setClaveAbierta(null);
  if (visible && enfocada && clave && claveAbierta === null) setClaveAbierta(clave);

  useEffect(() => {
    if (visible && (!enfocada || !clave || (claveAbierta && claveAbierta !== clave))) onCerrar();
  }, [visible, enfocada, clave, claveAbierta, onCerrar]);

  if (!contexto) return null;
  return <ContenidoModalChat key={clave} contexto={contexto} onCerrar={onCerrar}
    visible={visible && enfocada && claveAbierta === clave} verificando={verificando} fotoParticipante={fotoParticipante} />;
}

function ContenidoModalChat({
  contexto, visible, onCerrar, fotoParticipante, verificando,
}: Pick<ModalChatInAppProps, "visible" | "onCerrar" | "fotoParticipante" | "verificando"> & { contexto: ContextoChat }) {
  const { colores } = useAltokkeTheme();
  const insets = useSafeAreaInsets();
  const {
    mensajes, cargando, errorCarga, errorConexion, errorLectura, errorEnvio, enviando, habilitado, cerrada,
    borrador: texto, cambiarBorrador, quickRepliesDisponibles, enviarTexto, enviarQuickReply,
    recargar, reintentarLectura, habilitarEnvio,
  } = useInAppComunicacion(contexto, visible && !verificando);
  const { rol: rolUsuario, usuarioId: usuarioActualId } = contexto;
  const mensajesRecientes = useMemo(() => habilitado && !verificando ? [...mensajes].reverse() : [],
    [habilitado, verificando, mensajes]);
  const envioBloqueado = !habilitado || verificando || enviando || errorEnvio === "incierto";

  useEffect(() => {
    if (visible && cerrada) {
      onCerrar();
      Alert.alert("Chat no disponible", "El chat se cerró o cambió la asignación del viaje.");
    }
  }, [visible, cerrada, onCerrar]);

  return (
    <Modal
      visible={visible && !cerrada}
      animationType="slide"
      transparent={false}
      onRequestClose={onCerrar}
    >
      <KeyboardAvoidingView
        style={[
          styles.contenedor,
          { backgroundColor: colores.fondo, paddingTop: insets.top },
        ]}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* Cabecera */}
        <View
          style={[
            styles.cabecera,
            {
              backgroundColor: colores.superficie,
              borderBottomColor: colores.linea,
            },
          ]}
        >
          <View style={styles.cabeceraInfo}>
            <Text style={[styles.cabeceraTitulo, { color: colores.texto }]}>
              Chat del viaje
            </Text>
            <Text style={[styles.cabeceraSubtitulo, { color: colores.secundario }]}>
              {rolUsuario === "pasajero" ? "Conductor" : "Pasajero"} • Altokke Seguro
            </Text>
          </View>

          <Pressable
            style={({ pressed }) => [styles.botonCerrar, pressed && { opacity: 0.7 }]}
            onPress={onCerrar}
            hitSlop={12}
          >
            <Ionicons name="close" size={24} color={colores.texto} />
          </Pressable>
        </View>

        {(errorCarga || errorConexion) && (
          <View style={styles.avisoChat}>
            <Text accessibilityRole="alert" style={{ color: colores.texto }}>
              {errorCarga ? "No se pudieron consultar los mensajes." : "Se interrumpió la conexión en vivo."}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void recargar()} disabled={cargando}>
              <Text style={{ color: colores.primario }}>Volver a consultar</Text>
            </Pressable>
          </View>
        )}
        {errorLectura && (
          <View style={styles.avisoChat}>
            <Text accessibilityRole="alert" style={{ color: colores.texto }}>
              No se pudo confirmar la lectura de algunos mensajes.
            </Text>
            <Pressable accessibilityRole="button" onPress={reintentarLectura}>
              <Text style={{ color: colores.primario }}>Reintentar lectura</Text>
            </Pressable>
          </View>
        )}

        {/* Lista de mensajes */}
        {(verificando || cargando) && mensajesRecientes.length === 0 ? (
          <View style={styles.centro}>
            <ActivityIndicator size="small" color={colores.primario} />
            <Text style={[styles.textoVacio, { color: colores.secundario }]}>
              {verificando ? "Verificando la asignación..." : "Cargando mensajes..."}
            </Text>
          </View>
        ) : mensajesRecientes.length === 0 ? (
          <View style={styles.centro}>
            {!errorCarga && (
              <>
                <Ionicons name="chatbubbles-outline" size={48} color={colores.secundario} />
                <Text style={[styles.textoVacio, { color: colores.secundario }]}>
                  Comunícate de forma segura sin compartir tu número privado.
                </Text>
              </>
            )}
          </View>
        ) : (
          <FlatList
            data={mensajesRecientes}
            inverted
            keyboardShouldPersistTaps="handled"
            keyExtractor={(m) => m.id}
            contentContainerStyle={styles.listaMensajes}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => {
              const esMio = item.remitente_id === usuarioActualId;
              const hora = new Date(instanteChat(item.creado_en)).toLocaleTimeString("es-PE", {
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <View
                  style={[
                    styles.burbujaContenedor,
                    esMio ? styles.burbujaMiaContenedor : styles.burbujaOtroContenedor,
                  ]}
                >
                  {!esMio && fotoParticipante ? (
                    <Image source={{ uri: fotoParticipante }} style={styles.avatar} />
                  ) : null}
                  <View
                    style={[
                      styles.burbuja,
                      esMio
                        ? [styles.burbujaMia, { backgroundColor: colores.primario }]
                        : [
                            styles.burbujaOtro,
                            {
                              backgroundColor: colores.superficie,
                              borderColor: colores.linea,
                            },
                          ],
                    ]}
                  >
                    <Text
                      style={[
                        styles.mensajeTexto,
                        { color: esMio ? "#FFFFFF" : colores.texto },
                      ]}
                    >
                      {item.contenido}
                    </Text>
                    <Text
                      style={[
                        styles.mensajeHora,
                        { color: esMio ? "rgba(255,255,255,0.7)" : colores.secundario },
                      ]}
                    >
                      {hora}
                    </Text>
                  </View>
                </View>
              );
            }}
          />
        )}

        {/* Respuestas rápidas */}
        <View style={styles.zonaQuickReplies}>
          <FlatList
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            data={quickRepliesDisponibles}
            keyExtractor={(q) => q.id}
            contentContainerStyle={styles.quickRepliesList}
            renderItem={({ item }) => (
              <Pressable
                style={[
                  styles.pillQuickReply,
                  {
                    backgroundColor: colores.campo,
                    borderColor: colores.linea,
                  },
                ]}
                onPress={() => void enviarQuickReply(item.texto)}
                disabled={envioBloqueado}
              >
                <Text style={[styles.pillTexto, { color: colores.texto }]}>
                  {item.texto}
                </Text>
              </Pressable>
            )}
          />
        </View>

        {errorEnvio && (
          <View style={styles.avisoChat}>
            <Text accessibilityRole="alert" style={{ color: colores.texto }}>
              {errorEnvio === "incierto"
                ? "El mensaje pudo haberse enviado. Revisa el chat antes de volver a enviarlo."
                : "No se pudo enviar el mensaje. Inténtalo de nuevo."}
            </Text>
            {errorEnvio === "incierto" && !cargando && !errorCarga && (
              <Pressable accessibilityRole="button" onPress={habilitarEnvio}>
                <Text style={{ color: colores.primario }}>Ya revisé el chat</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Input para escribir */}
        <View
          style={[
            styles.barraInput,
            {
              backgroundColor: colores.superficie,
              borderTopColor: colores.linea,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colores.campo,
                color: colores.texto,
                borderColor: colores.linea,
              },
            ]}
            placeholder="Escribe un mensaje..."
            placeholderTextColor={colores.secundario}
            value={texto}
            onChangeText={cambiarBorrador}
            editable={habilitado && !verificando}
            maxLength={500}
            returnKeyType="send"
            onSubmitEditing={() => void enviarTexto()}
            multiline={false}
          />

          <Pressable
            style={[
              styles.botonEnviar,
              { backgroundColor: colores.primario },
              (!textoChat(texto) || envioBloqueado) && { opacity: 0.5 },
            ]}
            onPress={() => void enviarTexto()}
            disabled={!textoChat(texto) || envioBloqueado}
          >
            {enviando ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={18} color="#FFFFFF" />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  avisoChat: { paddingHorizontal: 16, paddingVertical: 6 },
  contenedor: {
    flex: 1,
  },
  cabecera: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  cabeceraInfo: {
    flex: 1,
  },
  cabeceraTitulo: {
    fontSize: 17,
    fontWeight: "800",
  },
  cabeceraSubtitulo: {
    fontSize: 12,
    marginTop: 2,
  },
  botonCerrar: {
    padding: 6,
  },
  centro: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  textoVacio: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 260,
  },
  listaMensajes: {
    padding: 16,
    gap: 10,
  },
  burbujaContenedor: {
    flexDirection: "row",
    marginBottom: 8,
  },
  burbujaMiaContenedor: {
    justifyContent: "flex-end",
  },
  burbujaOtroContenedor: {
    justifyContent: "flex-start",
  },
  avatar: { width: 30, height: 30, borderRadius: 15, marginRight: 8 },
  burbuja: {
    maxWidth: "80%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
  },
  burbujaMia: {
    borderBottomRightRadius: 4,
  },
  burbujaOtro: {
    borderBottomLeftRadius: 4,
    borderWidth: 1,
  },
  mensajeTexto: {
    fontSize: 14,
    lineHeight: 20,
  },
  mensajeHora: {
    fontSize: 10,
    marginTop: 4,
    alignSelf: "flex-end",
    fontVariant: ["tabular-nums"],
  },
  zonaQuickReplies: {
    paddingVertical: 8,
  },
  quickRepliesList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  pillQuickReply: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  pillTexto: {
    fontSize: 12,
    fontWeight: "600",
  },
  barraInput: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 10,
  },
  input: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
    fontSize: 14,
    borderWidth: 1,
  },
  botonEnviar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
