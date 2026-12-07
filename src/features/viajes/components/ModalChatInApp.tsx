import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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
import {
  useInAppComunicacion,
} from "@/features/viajes/hooks/useInAppComunicacion";

export interface ModalChatInAppProps {
  visible: boolean;
  onCerrar: () => void;
  viajeId: string | null;
  usuarioActualId: string | null;
  rolUsuario: "conductor" | "pasajero";
  fotoParticipante?: string | null;
}

export function ModalChatInApp({
  visible,
  onCerrar,
  viajeId,
  usuarioActualId,
  rolUsuario,
  fotoParticipante,
}: ModalChatInAppProps) {
  const { colores } = useAltokkeTheme();
  const insets = useSafeAreaInsets();
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState(false);

  const {
    mensajes,
    cargando,
    quickRepliesDisponibles,
    enviarTexto,
    enviarQuickReply,
    marcarComoLeidos,
  } = useInAppComunicacion({
    viajeId,
    usuarioActualId,
    rolUsuario,
  });

  const mensajesRecientes = useMemo(() => [...mensajes].reverse(), [mensajes]);

  useEffect(() => {
    if (visible) {
      marcarComoLeidos();
    }
  }, [visible, marcarComoLeidos]);

  const handleEnviar = async () => {
    if (!texto.trim() || enviando) return;
    const contenido = texto.trim();
    setErrorEnvio(false);
    setEnviando(true);
    try {
      const enviado = await enviarTexto(contenido);
      if (enviado) setTexto((actual) => actual.trim() === contenido ? "" : actual);
      else setErrorEnvio(true);
    } finally {
      setEnviando(false);
    }
  };

  const handleQuickReply = async (item: (typeof quickRepliesDisponibles)[number]) => {
    if (enviando) return;
    setEnviando(true);
    try {
      setErrorEnvio(false);
      if (!(await enviarQuickReply(item))) setErrorEnvio(true);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      visible={visible}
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

        {/* Lista de mensajes */}
        {cargando && mensajes.length === 0 ? (
          <View style={styles.centro}>
            <ActivityIndicator size="small" color={colores.primario} />
            <Text style={[styles.textoVacio, { color: colores.secundario }]}>
              Cargando mensajes...
            </Text>
          </View>
        ) : mensajes.length === 0 ? (
          <View style={styles.centro}>
            <Ionicons
              name="chatbubbles-outline"
              size={48}
              color={colores.secundario}
            />
            <Text style={[styles.textoVacio, { color: colores.secundario }]}>
              Comunícate de forma segura sin compartir tu número privado.
            </Text>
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
              const hora = new Date(item.creado_en).toLocaleTimeString("es-PE", {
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
                onPress={() => handleQuickReply(item)}
                disabled={enviando}
              >
                <Text style={[styles.pillTexto, { color: colores.texto }]}>
                  {item.texto}
                </Text>
              </Pressable>
            )}
          />
        </View>

        {errorEnvio && (
          <Text accessibilityRole="alert" style={{ color: colores.texto, paddingHorizontal: 16 }}>
            No se pudo enviar el mensaje. Inténtalo de nuevo.
          </Text>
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
            onChangeText={setTexto}
            returnKeyType="send"
            onSubmitEditing={handleEnviar}
            multiline={false}
          />

          <Pressable
            style={[
              styles.botonEnviar,
              { backgroundColor: colores.primario },
              (!texto.trim() || enviando) && { opacity: 0.5 },
            ]}
            onPress={handleEnviar}
            disabled={!texto.trim() || enviando}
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
