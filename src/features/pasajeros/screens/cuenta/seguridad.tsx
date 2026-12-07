import { router } from "expo-router";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  BarraSuperiorNavegacion,
  CampoTexto,
  ContenedorGrupoAjustes,
  FilaOpcionMenu,
} from "@/shared/components/ui";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { useCambiarPassword } from "@/features/autenticacion/hooks/useCambiarPassword";

export default function Seguridad() {
  const { colores } = useAltokkeTheme();
  const { user } = useAuth();
  const social = Boolean(user?.identities?.length) && !user?.identities?.some((identidad) => identidad.provider === "email");
  const [passwordActual, setPasswordActual] = useState("");
  const [modalVisible, setModalVisible] = useState(false);
  const [nuevaPassword, setNuevaPassword] = useState("");
  const [confirmarPassword, setConfirmarPassword] = useState("");

  const { cargando: actualizando, cambiarPassword } = useCambiarPassword({
    requierePasswordActual: true,
    onExito: () => {
      setModalVisible(false);
      setPasswordActual("");
      setNuevaPassword("");
      setConfirmarPassword("");
      Alert.alert(
        "Contraseña actualizada",
        "Tu contraseña ha sido cambiada exitosamente."
      );
    },
  });

  const cerrarModal = () => {
    if (actualizando) return;
    setModalVisible(false);
    setPasswordActual("");
    setNuevaPassword("");
    setConfirmarPassword("");
  };

  const ejecutarCambioPassword = async () => {
    await cambiarPassword(nuevaPassword, confirmarPassword, passwordActual);
  };

  return (
    <View style={[styles.pantalla, { backgroundColor: colores.fondo }]}>
      <BarraSuperiorNavegacion titulo="Seguridad" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.contenido}
      >
        <View
          style={[
            styles.introduccion,
            {
              backgroundColor: colores.superficie,
              borderColor: colores.linea,
              borderWidth: 1,
            },
          ]}
        >
          <View style={styles.introSuperior}>
            <Ionicons
              name="shield-checkmark"
              size={24}
              color={colores.exitoTexto}
            />
            <Text style={[styles.introTitulo, { color: colores.texto }]}>
              Tu cuenta está protegida
            </Text>
          </View>

          <Text
            style={[styles.introDescripcion, { color: colores.secundario }]}
          >
            Administra tus métodos de acceso y credenciales de seguridad para
            mantener tu cuenta a salvo.
          </Text>
        </View>

        <ContenedorGrupoAjustes titulo="CREDENCIALES DE ACCESO">
          <FilaOpcionMenu
            icono="lock-closed-outline"
            titulo="Contraseña"
            descripcion="Cambia tu clave de inicio de sesión"
            onPress={() => social ? router.push("/recuperar-cuenta") : setModalVisible(true)}
            ultimo
          />
        </ContenedorGrupoAjustes>
      </ScrollView>

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={cerrarModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalFondo}
        >
          <ScrollView
            contentContainerStyle={styles.modalScroll}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            showsVerticalScrollIndicator={false}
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
                Cambiar contraseña
              </Text>

              <Pressable
                onPress={cerrarModal}
                disabled={actualizando}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Cerrar modal"
                style={({ pressed }) => [pressed && { opacity: 0.6 }]}
              >
                <Ionicons
                  name="close"
                  size={22}
                  color={colores.secundario}
                />
              </Pressable>
            </View>

            <Text
              style={[
                styles.modalDescripcion,
                { color: colores.secundario },
              ]}
            >
              Escribe y confirma tu nueva contraseña. Debe contener al menos 8
              caracteres, una mayúscula, un número y un símbolo.
            </Text>

            <CampoTexto etiqueta="Contraseña actual" value={passwordActual} onChangeText={setPasswordActual} esPassword />

            <CampoTexto
              etiqueta="Nueva contraseña"
              placeholder="Mínimo 8 caracteres"
              value={nuevaPassword}
              onChangeText={setNuevaPassword}
              esPassword
            />

            <CampoTexto
              etiqueta="Confirmar contraseña"
              placeholder="Repite la contraseña"
              value={confirmarPassword}
              onChangeText={setConfirmarPassword}
              esPassword
            />

            <Pressable
              onPress={ejecutarCambioPassword}
              disabled={
                actualizando ||
                !passwordActual || !nuevaPassword ||
                !confirmarPassword
              }
              accessibilityRole="button"
              accessibilityLabel="Guardar contraseña"
              style={({ pressed }) => [
                styles.botonGuardar,
                {
                  backgroundColor: pressed
                    ? colores.primarioPresionado
                    : colores.primario,
                  opacity:
                    actualizando || !nuevaPassword || !confirmarPassword
                      ? 0.5
                      : 1,
                },
              ]}
            >
              {actualizando ? (
                <ActivityIndicator
                  size="small"
                  color={colores.textoBoton}
                />
              ) : (
                <Text
                  style={[
                    styles.textoGuardar,
                    { color: colores.textoBoton },
                  ]}
                >
                  Guardar contraseña
                </Text>
              )}
            </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1 },
  contenido: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 40,
    gap: 24,
  },
  introduccion: {
    borderRadius: 18,
    padding: 18,
    gap: 10,
  },
  introSuperior: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  introTitulo: {
    flex: 1,
    fontSize: 17,
    fontWeight: "700",
  },
  introDescripcion: {
    fontSize: 13,
    lineHeight: 20,
  },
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
  modalScroll: { flexGrow: 1, justifyContent: "center", paddingVertical: 16 },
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
