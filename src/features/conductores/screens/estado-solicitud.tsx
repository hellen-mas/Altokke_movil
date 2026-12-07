import { authService } from "@/features/autenticacion/services/authService";
import { useIsLoading, useUserId } from "@/features/autenticacion/hooks/useAuth";
import { supabase } from "@/shared/api/supabase";
import {
  EstadoConductor,
  obtenerEstadoConductor,
} from "@/features/conductores/services/conductorService";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { mapearErrorDatabase } from "@/shared/utils/erroresDatabase";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useEffect } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { styles } from "./estado-solicitud.styles";

type Icono = keyof typeof Ionicons.glyphMap;

const ESTADOS: Record<
  EstadoConductor,
  { 
    titulo: string; 
    descripcion: string; 
    etiqueta: string; 
    icono: Icono;
  }
> = {
  pendiente: {
    titulo: "Solicitud en revisión",
    descripcion:
      "Estamos verificando tu información y documentos. Te informaremos cuando termine la revisión.",
    etiqueta: "En revisión",
    icono: "time-outline",
  },
  aprobado: {
    titulo: "¡Todo está listo!",
    descripcion:
      "Tu solicitud fue aprobada. Ya puedes comenzar a recibir viajes con Altokke.",
    etiqueta: "Aprobada",
    icono: "checkmark-outline",
  },
  rechazado: {
    titulo: "Solicitud observada",
    descripcion:
      "Encontramos observaciones en tu solicitud. Comunícate con soporte para conocer los detalles.",
    etiqueta: "Requiere atención",
    icono: "alert-outline",
  },
  suspendido: {
    titulo: "Cuenta suspendida",
    descripcion:
      "Tu acceso como conductor está suspendido. Comunícate con soporte para recibir ayuda.",
    etiqueta: "Suspendida",
    icono: "lock-closed-outline",
  },
};

export default function EstadoSolicitudScreen() {
  const { colores } = useAltokkeTheme();
  const userId = useUserId();
  const cargandoSesion = useIsLoading();
  const queryClient = useQueryClient();

  const {
    data: solicitud,
    isFetching: cargando,
    error,
    refetch,
  } = useQuery({
    queryKey: ["estado-solicitud-conductor", userId],
    // La consulta solo consulta: la navegación se decide en los efectos de abajo
    queryFn: async () => {
      const estado = await obtenerEstadoConductor(userId!);
      if (estado !== "rechazado") return { estado, motivo: null, errorMotivo: false };

      const { data, error } = await supabase.rpc("obtener_motivo_expediente_kyc");
      return { estado, motivo: error ? null : data, errorMotivo: Boolean(error) };
    },
    enabled: !!userId,
    staleTime: 0,
    retry: 1,
    networkMode: "always",
  });
  const estado = solicitud?.estado;

  useFocusEffect(useCallback(() => { void refetch(); }, [refetch]));
  useEffect(() => {
    if (!userId) return;
    const canal = supabase.channel(`solicitud-kyc:${userId}`)
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "conductores_perfil", filter: `usuario_id=eq.${userId}`,
      }, () => void queryClient.invalidateQueries({ queryKey: ["estado-solicitud-conductor", userId] }))
      .subscribe();
    return () => { void supabase.removeChannel(canal); };
  }, [queryClient, userId]);

  useEffect(() => {
    if (!cargandoSesion && !userId) router.replace("/login");
  }, [cargandoSesion, userId]);

  useEffect(() => {
    if (estado === "aprobado") {
      router.replace("/conductor/inicio");
    }
  }, [estado]);

  useEffect(() => {
    if (error) {
      Alert.alert(
        "No se pudo consultar",
        mapearErrorDatabase(error, "Inténtalo nuevamente.")
      );
    }
  }, [error]);

  const cerrarSesion = async () => {
    try {
      await authService.cerrarSesion();
      router.replace("/login");
    } catch {
      Alert.alert("Error", "No se pudo cerrar la sesión.");
    }
  };

  const configuracion = estado ? ESTADOS[estado] : null;
  const esAprobado = estado === "aprobado";

  const colorEstado =
    estado === "rechazado" || estado === "suspendido"
      ? colores.error
      : colores.exitoTexto;

  const fondoIcono =
    estado === "rechazado" || estado === "suspendido"
      ? colores.errorFondo
      : colores.exitoFondo;

  return (
    <SafeAreaView
      style={[
        styles.pantalla,
        { backgroundColor: colores.fondo },
      ]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contenido}>
          {cargando ? (
            <View style={styles.centro}>
              <ActivityIndicator
                size="large"
                color={colores.exitoTexto}
              />
              <Text
                style={[
                  styles.descripcion,
                  { color: colores.secundario },
                ]}
              >
                Consultando tu solicitud...
              </Text>
            </View>
          ) : configuracion ? (
            <>
              <View
                style={[
                  styles.iconoContenedor,
                  { backgroundColor: fondoIcono },
                ]}
              >
                <Ionicons
                  name={configuracion.icono}
                  size={34}
                  color={colorEstado}
                />
              </View>

              <Text
                style={[
                  styles.titulo,
                  { color: colores.texto },
                ]}
              >
                {configuracion.titulo}
              </Text>

              <Text
                style={[
                  styles.descripcion,
                  { color: colores.secundario },
                ]}
              >
                {solicitud?.errorMotivo
                  ? "No pudimos cargar el motivo de la observación. Toca «Actualizar estado» para intentarlo de nuevo."
                  : solicitud?.motivo || configuracion.descripcion}
              </Text>

              <View
                style={[
                  styles.tarjeta,
                  {
                    backgroundColor: colores.superficie,
                    borderColor: colores.linea,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.etiqueta,
                    { color: colores.secundario },
                  ]}
                >
                  ESTADO ACTUAL
                </Text>

                <View style={styles.filaEstado}>
                  <Ionicons
                    name={configuracion.icono}
                    size={20}
                    color={colorEstado}
                  />

                  <Text
                    style={[
                      styles.valorEstado,
                      { color: colores.texto },
                    ]}
                  >
                    {configuracion.etiqueta}
                  </Text>
                </View>
              </View>
            </>
          ) : (
            <>
              <View
                style={[
                  styles.iconoContenedor,
                  { backgroundColor: colores.campo },
                ]}
              >
                <Ionicons
                  name="cloud-offline-outline"
                  size={32}
                  color={colores.secundario}
                />
              </View>

              <Text
                style={[
                  styles.titulo,
                  { color: colores.texto },
                ]}
              >
                No pudimos cargar tu solicitud
              </Text>

              <Text
                style={[
                  styles.descripcion,
                  { color: colores.secundario },
                ]}
              >
                Comprueba tu conexión e inténtalo nuevamente.
              </Text>
            </>
          )}
        </View>

        <View style={styles.acciones}>
          <Pressable
            disabled={cargando || esAprobado}
            onPress={() => void refetch()}
            style={({ pressed }) => [
              styles.botonPrincipal,
              {
                backgroundColor: colores.primario,
                opacity:
                  cargando || esAprobado
                    ? 0.55
                    : pressed 
                      ? 0.8
                      : 1,
              },
            ]}
          >
            <Text
              style={[
                styles.textoPrincipal,
                { color: colores.textoBoton },
              ]}
            >
              {esAprobado ? "Abriendo tu cuenta..." : "Actualizar estado"}
            </Text>

            <Ionicons
              name={
                esAprobado
                  ? "arrow-forward"
                  : "refresh-outline"
              }
              size={18}
              color={colores.textoBoton}
            />
          </Pressable>

          {(estado === "pendiente" || estado === "rechazado") && (
            <Pressable accessibilityRole="button" style={styles.botonSecundario}
              onPress={() => router.push("/(auth)/documentos-solicitud")}>
              <Text style={[styles.textoSecundario, { color: colores.primario }]}>
                Ver o actualizar mis documentos
              </Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => void cerrarSesion()}
            style={styles.botonSecundario}
          >
            <Text
              style={[
                styles.textoSecundario,
                { color: colores.secundario },
              ]}
            >
              Cerrar sesión
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
