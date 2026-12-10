import { EncabezadoPantalla } from "@/features/pasajeros/components/EncabezadoPantalla";
import { IdMetodoPago, METODOS_PAGO } from "@/features/pasajeros/constants/cuenta";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { usePerfilPasajero } from "@/features/pasajeros/hooks/use-perfil-pasajero";
import { useAuthStore } from "@/features/autenticacion/store/authStore";
import { useViajeStore } from "@/features/viajes/store/viajeStore";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { Ionicons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

function LogoMetodo({ id, colorBoton }: { id: IdMetodoPago; colorBoton: string }) {
  if (id === "efectivo") {
    return (
      <View style={[styles.logo, { backgroundColor: colorBoton }]}>
        <Ionicons name="cash-outline" size={22} color="#FFFFFF" />
      </View>
    );
  }

  const esYape = id === "yape";

  return (
    <View
      style={[styles.logo, { backgroundColor: esYape ? "#742284" : "#00C2CB" }]}
    >
      <Text style={styles.textoLogo}>{esYape ? "yape" : "plin"}</Text>
    </View>
  );
}

export default function MetodosPago() {
  const { colores } = useAltokkeTheme();
  const { userId } = useAuth();
  const { perfil, guardarPreferencias, cargando, error, recargar } = usePerfilPasajero();
  const metodoActivo = perfil?.preferencias?.metodo_pago ?? (perfil ? "efectivo" : null);
  const bloqueo = useRef(false);
  const [guardando, setGuardando] = useState(false);

  const seleccionarMetodo = async (id: IdMetodoPago) => {
    if (bloqueo.current || !userId || !perfil || id === metodoActivo) return;
    const { versionCuenta } = useViajeStore.getState();
    bloqueo.current = true;
    setGuardando(true);
    try {
      await guardarPreferencias({ metodo_pago: id });
      if (useAuthStore.getState().userId === userId) useViajeStore.getState().aplicarMetodoPredeterminado(id, versionCuenta);
    } catch {
      if (useAuthStore.getState().userId === userId) Alert.alert("No se pudo guardar", "Se conservó el método anterior.");
    } finally {
      bloqueo.current = false;
      setGuardando(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colores.fondo }]}>
      <EncabezadoPantalla titulo="Métodos de pago" />

      <FlatList
        data={METODOS_PAGO}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.contenido}
        renderItem={({ item: metodo }) => {
          const esPrincipal = metodo.id === metodoActivo;

          return (
            <Pressable
              style={({ pressed }) => [
                styles.fila,
                { borderBottomColor: colores.linea },
                pressed && { opacity: 0.7 },
              ]}
              onPress={() => void seleccionarMetodo(metodo.id)}
              disabled={guardando || !perfil}
              hitSlop={6}
              accessibilityRole="radio"
              accessibilityState={{ checked: esPrincipal, disabled: guardando || !perfil }}
            >
              <LogoMetodo id={metodo.id} colorBoton={colores.primario} />

              <View style={styles.textos}>
                <Text style={[styles.nombre, { color: colores.texto }]}>{metodo.nombre}</Text>
                <Text style={[styles.descripcion, { color: colores.secundario }]}>{metodo.descripcion}</Text>
              </View>

              {esPrincipal && (
                <View style={[styles.insignia, { backgroundColor: colores.exitoFondo }]}>
                  <Text style={[styles.textoInsignia, { color: colores.exitoTexto }]}>Predeterminado</Text>
                </View>
              )}

              <Ionicons
                name={esPrincipal ? "radio-button-on" : "radio-button-off"}
                size={22}
                color={
                  esPrincipal
                    ? colores.exitoTexto
                    : colores.secundario
                }
              />
            </Pressable>
          );
        }}
        ListFooterComponent={
          <Text style={[styles.aviso, { color: colores.secundario }]}
            onPress={error ? () => void recargar() : undefined} accessibilityRole={error ? "button" : undefined}>
            {cargando ? "Cargando métodos de pago…" : error ? "No pudimos consultar tu método. Reintentar" :
              "El método guardado se usa como predeterminado. Coordina Yape o Plin con tu conductor. Este ajuste no recarga la billetera."}
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  contenido: {
    paddingHorizontal: 20,
    paddingBottom: 30,
  },

  fila: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },

  logo: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  textoLogo: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },

  textos: {
    flex: 1,
  },

  nombre: {
    fontSize: 15,
    fontWeight: "600",
  },

  descripcion: {
    marginTop: 2,
    fontSize: 12,
  },

  insignia: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },

  textoInsignia: {
    fontSize: 11,
    fontWeight: "700",
  },

  aviso: {
    marginTop: 20,
    fontSize: 13,
    lineHeight: 18,
  },
});
