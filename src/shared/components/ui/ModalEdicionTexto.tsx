import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { useAsyncLock } from "@/shared/hooks/useAsyncLock";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { CampoTexto } from "./CampoTexto";

export interface PropsModalEdicionTexto {
  visible: boolean;
  titulo: string;
  descripcion?: string;
  etiqueta?: string;
  placeholder?: string;
  valor: string;
  onChangeValor: (texto: string) => void;
  onCerrar: () => void;
  onGuardar: (valor: string) => void | Promise<void>;
  guardando?: boolean;
  opciones?: readonly string[];
  tipoTeclado?: "default" | "email-address" | "phone-pad" | "numeric";
}

export function ModalEdicionTexto({
  visible,
  titulo,
  descripcion,
  etiqueta,
  placeholder,
  valor,
  onChangeValor,
  onCerrar,
  onGuardar,
  guardando = false,
  opciones,
  tipoTeclado = "default",
}: PropsModalEdicionTexto) {
  const { colores } = useAltokkeTheme();
  const { bloqueado, cerrojoRef, ejecutarSeguro } = useAsyncLock();
  const [error, setError] = useState("");
  const ocupado = guardando || bloqueado;
  const valorLimpio = valor.trim();
  const deshabilitado = ocupado || !valorLimpio || Boolean(opciones && !opciones.includes(valorLimpio));

  const cerrar = () => {
    if (guardando || cerrojoRef.current) return;
    setError("");
    onCerrar();
  };

  const cambiar = (texto: string) => {
    setError("");
    onChangeValor(texto);
  };

  const guardar = () => {
    if (deshabilitado) return;
    void ejecutarSeguro(async () => {
      setError("");
      try {
        await onGuardar(valorLimpio);
      } catch {
        setError("No se pudieron guardar los cambios. Vuelve a intentarlo.");
      }
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={cerrar}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.modalFondo}
      >
        <View
          style={[
            styles.modalCaja,
            {
              backgroundColor: colores.superficie,
              borderColor: colores.linea,
            },
          ]}
        >
          <View style={styles.modalCabecera}>
            <Text style={[styles.modalTitulo, { color: colores.texto }]}>
              {titulo}
            </Text>

            <Pressable
              onPress={cerrar}
              disabled={ocupado}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Cerrar modal"
              style={({ pressed }) => [pressed && { opacity: 0.6 }]}
            >
              <Ionicons name="close" size={22} color={colores.secundario} />
            </Pressable>
          </View>

          {descripcion ? (
            <Text
              style={[
                styles.modalDescripcion,
                { color: colores.secundario },
              ]}
            >
              {descripcion}
            </Text>
          ) : null}

          {opciones ? (
            <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
              {opciones.map((opcion) => (
                <Pressable
                  key={opcion}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: valor === opcion, disabled: ocupado }}
                  disabled={ocupado}
                  onPress={() => cambiar(opcion)}
                  style={{
                    minHeight: 44,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingHorizontal: 12,
                    borderRadius: 10,
                    backgroundColor: colores.campo,
                  }}
                >
                  <Ionicons
                    name={valor === opcion ? "radio-button-on" : "radio-button-off"}
                    color={valor === opcion ? colores.exitoTexto : colores.secundario}
                    size={20}
                  />
                  <Text style={{ color: colores.texto }}>{opcion}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <CampoTexto
              etiqueta={etiqueta}
              placeholder={placeholder}
              value={valor}
              onChangeText={cambiar}
              editable={!ocupado}
              keyboardType={tipoTeclado}
              autoFocus
            />
          )}

          {!!error && <Text accessibilityRole="alert" style={{ color: colores.error }}>{error}</Text>}
          <Pressable
            onPress={guardar}
            disabled={deshabilitado}
            accessibilityRole="button"
            accessibilityLabel="Guardar cambios"
            style={({ pressed }) => [
              styles.botonGuardar,
              {
                backgroundColor: pressed
                  ? colores.primarioPresionado
                  : colores.primario,
                opacity: deshabilitado ? 0.5 : 1,
              },
            ]}
          >
            {ocupado ? (
              <ActivityIndicator size="small" color={colores.textoBoton} />
            ) : (
              <Text
                style={[
                  styles.textoGuardar,
                  { color: colores.textoBoton },
                ]}
              >
                Guardar cambios
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalFondo: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  modalCaja: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    padding: 20,
    borderWidth: 1,
    borderRadius: 22,
    gap: 15,
  },
  modalCabecera: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  modalTitulo: {
    flex: 1,
    fontSize: 19,
    fontWeight: "700",
  },
  modalDescripcion: {
    fontSize: 13,
    lineHeight: 19,
  },
  botonGuardar: {
    minHeight: 48,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  textoGuardar: {
    fontSize: 14,
    fontWeight: "700",
  },
});

export default ModalEdicionTexto;
