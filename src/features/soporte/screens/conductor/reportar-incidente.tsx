import { useCallback, useRef, useState } from "react";
import { TabActions } from "@react-navigation/native";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { supabase } from "@/shared/api/supabase";
import { mapearErrorDatabase } from "@/shared/utils/erroresDatabase";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { AvisoInformativo } from "@/shared/components/ui";
import { useTemaConductor, type ColoresConductor } from "@/features/conductores/theme/temaConductor";

type TipoIncidente =
  | "SEGURIDAD"
  | "PASAJERO"
  | "PAGO"
  | "VEHICULO"
  | "OTRO";

// Esta función y esta tabla no están en los tipos generados; aquí se declara solo lo que se usa
type Respuesta = PromiseLike<{ error: { message?: string; code?: string } | null }>;
const incidentes = supabase as unknown as {
  rpc(nombre: "reportar_incidente", args: { p_tipo: string; p_descripcion: string }): Respuesta;
  from(tabla: "auditoria_logs"): { insert(fila: object): Respuesta };
};

export default function ReportarIncidenteConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const [tipo, setTipo] =
    useState<TipoIncidente | null>(null);

  const [descripcion, setDescripcion] = useState("");
  const [enviando, setEnviando] = useState(false);
  // Se cierra al primer toque, antes de que el botón se vuelva a dibujar
  const envioEnCurso = useRef(false);

  const { origen } = useLocalSearchParams<{ origen?: string }>();
  const navigation = useNavigation();
  const volverAlViaje = useCallback(() => {
    const tabs = navigation.getParent();
    if (origen !== "viaje" || !tabs) return false;
    tabs.dispatch(TabActions.jumpTo("viaje-activo"));
    return true;
  }, [navigation, origen]);

  useFocusEffect(useCallback(() => {
    const suscripcion = BackHandler.addEventListener("hardwareBackPress", volverAlViaje);
    return () => suscripcion.remove();
  }, [volverAlViaje]));

  const enviarReporte = async () => {
    if (envioEnCurso.current) return;
    if (!tipo) {
      Alert.alert(
        "Selecciona un tipo",
        "Indica qué tipo de incidente deseas reportar."
      );
      return;
    }

    if (descripcion.trim().length < 10) {
      Alert.alert(
        "Describe el incidente",
        "Escribe una descripción un poco más detallada (al menos 10 caracteres)."
      );
      return;
    }

    envioEnCurso.current = true;
    setEnviando(true);
    try {
      const { error } = await incidentes.rpc("reportar_incidente", {
        p_tipo: tipo,
        p_descripcion: descripcion.trim(),
      });

      if (error) {
        // Fallback si la migración aún no se sincronizó
        const { error: errDirect } = await incidentes.from("auditoria_logs").insert({
          accion: "INCIDENTE_REPORTADO",
          entidad: "soporte_incidentes",
          detalles: {
            tipo,
            descripcion: descripcion.trim(),
            reportado_en: new Date().toISOString(),
          },
        });
        if (errDirect) throw errDirect;
      }

      Alert.alert(
        "Reporte enviado",
        "Tu reporte fue registrado en el sistema de Altokke con éxito. El equipo de soporte lo revisará a la brevedad."
      );

      setTipo(null);
      setDescripcion("");
    } catch (err) {
      // El formulario no se borra: se puede volver a enviar
      Alert.alert(
        "No se pudo enviar",
        mapearErrorDatabase(err, "No se registró tu reporte. Inténtalo de nuevo.")
      );
    } finally {
      envioEnCurso.current = false;
      setEnviando(false);
    }
  };

  const opciones: {
    tipo: TipoIncidente;
    titulo: string;
    icono: keyof typeof Ionicons.glyphMap;
  }[] = [
    {
      tipo: "SEGURIDAD",
      titulo: "Seguridad",
      icono: "shield-outline",
    },
    {
      tipo: "PASAJERO",
      titulo: "Problema con pasajero",
      icono: "person-outline",
    },
    {
      tipo: "PAGO",
      titulo: "Pago o tarifa",
      icono: "cash-outline",
    },
    {
      tipo: "VEHICULO",
      titulo: "Vehículo",
      icono: "car-outline",
    },
    {
      tipo: "OTRO",
      titulo: "Otro",
      icono: "ellipsis-horizontal-outline",
    },
  ];

  return (
    <View style={styles.container}>
      <CabeceraConductor
          titulo="Reportar incidente"
          mostrarAtras
          onAtras={() => {
            if (!volverAlViaje()) router.back();
          }}
          compacta
        />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        
        <View style={styles.contenido}>
          <Text style={styles.tituloSeccion}>
            Tipo de incidente
          </Text>

          <View style={styles.opciones}>
            {opciones.map((opcion) => {
              const seleccionado =
                tipo === opcion.tipo;

              return (
                <Pressable
                  key={opcion.tipo}
                  style={[
                    styles.opcion,
                    seleccionado &&
                      styles.opcionSeleccionada,
                  ]}
                  onPress={() =>
                    setTipo(opcion.tipo)
                  }
                >
                  <Ionicons
                    name={opcion.icono}
                    size={20}
                    color={
                      seleccionado
                        ? c.primario
                        : c.textoSec
                    }
                  />

                  <Text
                    style={[
                      styles.opcionTexto,
                      seleccionado &&
                        styles.opcionTextoSeleccionado,
                    ]}
                  >
                    {opcion.titulo}
                  </Text>

                  {seleccionado && (
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={c.primario}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.tituloDescripcion}>
            Describe lo ocurrido
          </Text>

          <TextInput
            value={descripcion}
            onChangeText={setDescripcion}
            placeholder="Explícanos brevemente qué sucedió..."
            placeholderTextColor={
              c.textoSec
            }
            multiline
            maxLength={600}
            textAlignVertical="top"
            style={styles.textArea}
          />

          <Text style={styles.contador}>
            {descripcion.length}/600
          </Text>

          <AvisoInformativo
            icono="shield-checkmark-outline"
            titulo="Tu reporte es confidencial"
            texto="La información enviada será utilizada únicamente para investigar y atender el incidente."
          />

          <Pressable
            style={({ pressed }) => [
              styles.botonEnviar,
              (pressed || enviando) && styles.botonPresionado,
              enviando && { opacity: 0.7 },
            ]}
            onPress={enviarReporte}
            disabled={enviando}
          >
            {enviando ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Ionicons
                  name="send-outline"
                  size={18}
                  color={"#FFFFFF"}
                />
                <Text style={styles.botonTexto}>
                  Enviar reporte
                </Text>
              </>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const crearEstilos = (c: ColoresConductor) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.fondo,
  },

  scrollContent: {
    paddingBottom: 30,
  },

  contenido: {
    marginHorizontal: 18,
    marginTop: 18,
  },

  tituloSeccion: {
    marginBottom: 9,
    color: c.texto,
    fontSize: 15,
    fontWeight: "800",
  },

  opciones: {
    gap: 8,
  },

  opcion: {
    minHeight: 55,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
  },

  opcionSeleccionada: {
    backgroundColor: c.primarioSuave,
  },

  opcionTexto: {
    flex: 1,
    color: c.texto,
    fontSize: 14,
    fontWeight: "600",
  },

  opcionTextoSeleccionado: {
    color: c.primario,
    fontWeight: "700",
  },

  tituloDescripcion: {
    marginTop: 20,
    marginBottom: 9,
    color: c.texto,
    fontSize: 15,
    fontWeight: "800",
  },

  textArea: {
    minHeight: 145,
    padding: 14,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: c.borde,
    backgroundColor: c.superficie,
    color: c.texto,
    fontSize: 13,
    lineHeight: 18,
  },

  contador: {
    marginTop: 5,
    textAlign: "right",
    color: c.textoSec,
    fontSize: 10,
  },

  botonEnviar: {
    height: 49,
    marginTop: 4,
    borderRadius: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: c.primario,
  },

  botonPresionado: {
    backgroundColor: c.primarioPresionado,
  },

  botonTexto: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
});
