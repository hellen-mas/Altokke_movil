import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { AvisoInformativo } from "@/shared/components/ui";
import { useTemaConductor, type ColoresConductor } from "@/features/conductores/theme/temaConductor";
import {
  MENSAJE_SOPORTE_CONDUCTOR,
  NUMERO_WHATSAPP_SOPORTE,
} from "@/features/soporte/constants/contactoSoporte";

interface PreguntaProps {
  pregunta: string;
  respuesta: string;
}

function PreguntaFrecuente({
  pregunta,
  respuesta,
}: PreguntaProps) {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const [abierta, setAbierta] = useState(false);

  return (
    <Pressable
      style={styles.pregunta}
      onPress={() => setAbierta(!abierta)}
    >
      <View style={styles.preguntaSuperior}>
        <Text style={styles.preguntaTitulo}>
          {pregunta}
        </Text>

        <Ionicons
          name={
            abierta
              ? "chevron-up"
              : "chevron-down"
          }
          size={18}
          color={c.textoSec}
        />
      </View>

      {abierta && (
        <Text style={styles.respuesta}>
          {respuesta}
        </Text>
      )}
    </Pressable>
  );
}

const TEMAS = [
  { titulo: "Cuenta y perfil", descripcion: "Tu información personal.", icono: "person-outline", ruta: "/conductor/cuenta/informacion-personal" },
  { titulo: "Problemas en un viaje", descripcion: "Reporta un incidente.", icono: "car-outline", ruta: "/conductor/cuenta/reportar-incidente" },
  { titulo: "Documentos", descripcion: "Verificación, SOAT y licencia.", icono: "document-text-outline", ruta: "/conductor/cuenta/documentos" },
] as const;

export default function CentroAyudaConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const contactarSoporte = async () => {
    const mensaje = encodeURIComponent(MENSAJE_SOPORTE_CONDUCTOR);
    const url = `https://wa.me/${NUMERO_WHATSAPP_SOPORTE}?text=${mensaje}`;

    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        "No se pudo abrir WhatsApp",
        "Intenta de nuevo en unos minutos."
      );
    }
  };

  return (
    <View style={styles.container}>

      <CabeceraConductor
          titulo="Centro de ayuda"
          mostrarAtras
          compacta
        />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >

        <View style={styles.introCard}>
          <View style={styles.introIcono}>
            <Ionicons
              name="help-circle-outline"
              size={28}
              color={c.primario}
            />
          </View>

          <View style={styles.introInformacion}>
            <Text style={styles.introTitulo}>
              ¿Cómo podemos ayudarte?
            </Text>

            <Text style={styles.introDescripcion}>
              Consulta las preguntas más frecuentes sobre tu cuenta,
              viajes y seguridad.
            </Text>
          </View>
        </View>

        <View style={styles.seccion}>
          <Text style={styles.tituloSeccion}>
            Temas frecuentes
          </Text>

          <View style={styles.temasCard}>
            {TEMAS.map((tema, indice) => (
              <Pressable
                key={tema.titulo}
                style={[styles.tema, indice === TEMAS.length - 1 && styles.ultimo]}
                onPress={() => router.push(tema.ruta)}
                accessibilityRole="button"
              >
                <View style={styles.temaIcono}>
                  <Ionicons name={tema.icono} size={19} color={c.primario} />
                </View>

                <View style={styles.temaInfo}>
                  <Text style={styles.temaTitulo}>{tema.titulo}</Text>
                  <Text style={styles.temaDescripcion}>{tema.descripcion}</Text>
                </View>

                <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.seccion}>
          <Text style={styles.tituloSeccion}>
            Preguntas frecuentes
          </Text>

          <View style={styles.preguntasCard}>
            <PreguntaFrecuente
              pregunta="¿Por qué un documento aparece en revisión?"
              respuesta="Significa que Altokke todavía está validando la información enviada. Cuando termine la revisión, su estado será actualizado."
            />

            <PreguntaFrecuente
              pregunta="¿Qué ocurre si cambio los datos de mi vehículo?"
              respuesta="Algunos cambios pueden requerir una nueva verificación antes de continuar conduciendo."
            />

            <PreguntaFrecuente
              pregunta="¿Cómo puedo reportar un problema durante un viaje?"
              respuesta="Puedes utilizar la opción Reportar incidente dentro de la sección Seguridad."
            />

            <PreguntaFrecuente
              pregunta="¿Cómo cambio mi contraseña?"
              respuesta="Puedes hacerlo desde Seguridad, en la opción Cambiar contraseña."
            />
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.botonSoporte,
            pressed && styles.botonPresionado,
          ]}
          onPress={contactarSoporte}
        >
          <Ionicons
            name="chatbubble-ellipses-outline"
            size={18}
            color={"#FFFFFF"}
          />

          <Text style={styles.botonTexto}>
            Contactar soporte
          </Text>
        </Pressable>

        <View style={styles.avisoContainer}>
          <AvisoInformativo
            icono="information-circle-outline"
            titulo="Estamos para ayudarte"
            texto="Si no encuentras una respuesta, puedes comunicarte con el equipo de soporte de Altokke."
          />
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

  introCard: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 18,
    marginTop: 16,
    gap: 12,
  },

  introIcono: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.superficie,
  },

  introInformacion: {
    flex: 1,
  },

  introTitulo: {
    color: c.texto,
    fontSize: 15,
    fontWeight: "800",
  },

  introDescripcion: {
    marginTop: 3,
    color: c.textoSec,
    fontSize: 11,
    lineHeight: 15,
  },

  seccion: {
    marginHorizontal: 18,
    marginTop: 18,
  },

  tituloSeccion: {
    marginBottom: 8,
    color: c.texto,
    fontSize: 15,
    fontWeight: "800",
  },

  temasCard: {
    overflow: "hidden",
  },

  tema: {
    minHeight: 67,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingHorizontal: 13,
    borderBottomWidth: 1,
    borderBottomColor: c.borde,
  },

  ultimo: {
    borderBottomWidth: 0,
  },

  temaIcono: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.primarioSuave,
  },

  temaInfo: {
    flex: 1,
  },

  temaTitulo: {
    color: c.texto,
    fontSize: 14,
    fontWeight: "700",
  },

  temaDescripcion: {
    marginTop: 2,
    color: c.textoSec,
    fontSize: 10,
  },

  preguntasCard: {
    overflow: "hidden",
  },

  pregunta: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: c.borde,
  },

  preguntaSuperior: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  preguntaTitulo: {
    flex: 1,
    color: c.texto,
    fontSize: 13,
    fontWeight: "700",
  },

  respuesta: {
    marginTop: 8,
    paddingRight: 24,
    color: c.textoSec,
    fontSize: 12,
    lineHeight: 15,
  },

  botonSoporte: {
    height: 48,
    marginHorizontal: 18,
    marginTop: 18,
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

  avisoContainer: {
    marginHorizontal: 18,
  },
});
