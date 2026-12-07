import {
  AvisoInformativo,
  BotonPrincipal,
  ContenedorPantalla,
  EncabezadoPagina,
  IndicadorPasos,
  TarjetaOpcion,
} from "@/shared/components/ui";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { useRegistroPasajero } from "@/features/pasajeros/store/registroPasajeroStore";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { authService } from "@/features/autenticacion/services/authService";
import { traducirErrorAuth } from "@/features/autenticacion/utils/erroresAuth";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useRef, useState } from "react";
import { 
  Alert, 
  Pressable, 
  StyleSheet, 
  Text, 
  View 
} from "react-native";

export default function PasajeroPreferenciasScreen() {
  const { colores } = useAltokkeTheme();
  const [notificaciones, setNotificaciones] = useState(true);
  const [ubicacion, setUbicacion] = useState(true);
  const [promociones, setPromociones] = useState(false);
  const [terminosAceptados, setTerminosAceptados] = useState(false);
  const [privacidadAceptada, setPrivacidadAceptada] = useState(false);
  const [loading, setLoading] = useState(false);

  const terminos = terminosAceptados && privacidadAceptada;

  const enviando = useRef(false);
  
  const { datosPersonales, clearRegistro } = useRegistroPasajero();
  
  const { login } = useAuth();

  const handleTerms = () => {
    Alert.alert(
      "Términos y condiciones",
      "1. Mayoría de edad (+18 años).\n" +
        "2. Uso responsable del servicio de mototaxi.\n" +
        "3. Veracidad de los datos proporcionados.\n" +
        "4. El uso indebido puede ocasionar la suspensión de la cuenta.",
      [{ text: "Entendido" }]
    );
  };

  const handlePrivacy = () => {
    Alert.alert(
      "Política de privacidad",
      "Altokke utiliza la información proporcionada " +
        "para gestionar tu cuenta y prestar el servicio " +
        "de transporte. Consulta la política completa " +
        "para conocer el tratamiento de tus datos.",
      [{ text: "Entendido" }]
    );
  };

  const opciones = [
    {
      icono: "notifications-outline" as const,
      titulo: "Notificaciones",
      descripcion: "Avisos sobre el estado del viaje y más",
      activa: notificaciones,
      alCambiar: setNotificaciones,
    },
    {
      icono: "location-outline" as const,
      titulo: "Ubicación en tiempo real",
      descripcion: "Seguridad durante el viaje",
      activa: ubicacion,
      alCambiar: setUbicacion,
    },
    {
      icono: "gift-outline" as const,
      titulo: "Novedades y promociones",
      descripcion: "Beneficios, descuentos y novedades",
      activa: promociones,
      alCambiar: setPromociones,
    },
  ];

  const handleCrearCuenta = async () => {
    if (enviando.current || !terminos) return;

    const {
      nombres, 
      apellidos, 
      telefono, 
      dni, 
      fechaNacimiento, 
      correo, 
      contrasena, 
      fotoPerfil, 
      fotoBase64 
    } = datosPersonales;

    if (!nombres || !apellidos || !telefono || !dni || !fechaNacimiento || !fotoPerfil) {
      return Alert.alert("Datos incompletos", "Faltan datos obligatorios (incluyendo tu fotografía de perfil). Regresa a los pasos anteriores para completarlos.");
    }

    enviando.current= true;
    setLoading(true);

    try {
      if (correo && contrasena) {
        const resultado = await authService.registrarPasajero({
          correo,
          contrasena,
          nombres,
          apellidos,
          telefono,
          dni,
          fechaNacimiento,
          notificaciones,
          ubicacion,
          promociones,
          fotoPerfil,
          fotoBase64,
        });

        clearRegistro();

        Alert.alert(
          resultado.session ? "Cuenta creada" : "Revisa tu correo",
          resultado.session
            ? resultado.avatarExitoso ? "Ya puedes continuar." : "La cuenta se creó. Puedes cargar tu foto desde Información personal."
            : "Si tu correo admite el registro, recibirás un enlace de confirmación. Después podrás iniciar sesión y cargar tu foto.",
          [
            {
              text: resultado.session ? "Continuar" : "Ir a iniciar sesión",
              onPress: async () => {
                if (!resultado.session || !await authService.sigueActiva(resultado.session).catch(() => false)) {
                  router.replace("/login");
                  return;
                }
                router.replace("/mapa");
              },
            },
          ],
          { cancelable: false }
        );

      } else {
        const sesion = await authService.obtenerSesionActiva();
        if (!sesion) {
          throw new Error("No hay una sesión activa para completar el registro.");
        }

        const resultado = await authService.actualizarPerfilOAuth(sesion.user.id, {
          nombres,
          apellidos,
          telefono,
          dni,
          fechaNacimiento,
          notificaciones,
          ubicacion,
          promociones,
          fotoPerfil,
          fotoBase64,
        });

        if (!await authService.sigueActiva(sesion)) return;
        login("pasajero");
        clearRegistro();
        if (!resultado.avatarExitoso || !resultado.perfilSincronizado) {
          Alert.alert("Cuenta registrada", resultado.avatarExitoso
            ? "Puedes revisar tus datos desde Información personal."
            : "Puedes volver a cargar la foto desde Información personal.");
        }
        router.replace("/mapa");
      }
    } catch (error: unknown) {
      Alert.alert("No se pudo crear la cuenta", traducirErrorAuth(error, "No fue posible registrar tu cuenta."));
    } finally {
      enviando.current = false;
      setLoading(false);
    }
  };

  return (
      <ContenedorPantalla 
        estilo={[
          styles.pantalla,
          { backgroundColor: colores.fondo },
        ]}
        estiloContenedorContenido={[
          styles.scrollContent,
          { backgroundColor: colores.fondo },
        ]}
      >
        <View style={styles.headerContainer}>
          <EncabezadoPagina
            titulo={"Preferencias\n"}
            tituloDestacado="y seguridad"
            descripcion="Personaliza tu experiencia."
          />
        </View>

        <IndicadorPasos pasoActual={3} totalPasos={3} />

        <View style={styles.seccionPreferencias}>
          <View style={styles.opcionesContainer}>
            {opciones.map((opcion) => (
              <TarjetaOpcion key={opcion.titulo} {...opcion} />
            ))}
          </View>
        </View>

        <AvisoInformativo
          texto="Tus datos están protegidos"
          icono="shield-checkmark-outline"
          style={styles.infoCard}
        />

        <View 
          style={[
            styles.terminosContainer,
            {
              backgroundColor: colores.superficie,
              borderColor: colores.linea,
            },
          ]}
        >
          {/* Checkbox 1: Términos y condiciones */}
          <Pressable
            style={styles.filaTerminos}
            onPress={() => setTerminosAceptados((valor) => !valor)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: terminosAceptados }}
            accessibilityLabel="He leído y acepto los términos y condiciones de Altokke"
          >
            <Ionicons
              name={terminosAceptados ? "checkbox" : "square-outline"}
              size={24}
              color={
                terminosAceptados
                  ? colores.exitoTexto
                  : colores.secundario
              }
            />
            <Text style={[styles.checkboxText, { color: colores.texto }]}>
              He leído y acepto los{" "}
              <Text onPress={handleTerms} style={[styles.enlaceInline, { color: colores.exitoTexto }]}>
                términos y condiciones
              </Text>{" "}
              del servicio.
            </Text>
          </Pressable>

          {/* Checkbox 2: Consentimiento LPDP Ley 29733 */}
          <Pressable
            style={styles.filaTerminos}
            onPress={() => setPrivacidadAceptada((valor) => !valor)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: privacidadAceptada }}
            accessibilityLabel="Autorizo el tratamiento de mis datos personales y geolocalización"
          >
            <Ionicons
              name={privacidadAceptada ? "checkbox" : "square-outline"}
              size={24}
              color={
                privacidadAceptada
                  ? colores.exitoTexto
                  : colores.secundario
              }
            />
            <Text style={[styles.checkboxText, { color: colores.texto }]}>
              Autorizo el tratamiento de mis datos personales y geolocalización según la{" "}
              <Text onPress={handlePrivacy} style={[styles.enlaceInline, { color: colores.exitoTexto }]}>
                política de privacidad
              </Text>{" "}
              (Ley N° 29733).
            </Text>
          </Pressable>
        </View>

        <View style={styles.bottomContainer}>
          <BotonPrincipal
            titulo={loading ? "Creando cuenta..." : "Crear cuenta"}
            mostrarIcono={!loading}
            icono="arrow-forward"
            cargando={loading}
            disabled={!terminos || loading}
            onPress={handleCrearCuenta}
            estilo={styles.botonFinal}
          />
        </View>
      </ContenedorPantalla>
  );
}

const styles = StyleSheet.create({
   pantalla: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 40,
  },
  headerContainer: {
    marginTop: 8,
    marginBottom: 8,
  },
  seccionPreferencias: {
    marginTop: 14,
    gap: 10,
  },
  encabezadoSeccion: {
    gap: 5,
  },
  tituloSeccion: {
    fontSize: 17,
    fontWeight: "700",
  },
  descripcionSeccion: {
    fontSize: 13,
    lineHeight: 19,
  },
  opcionesContainer: {
    gap: 10,
  },
  infoCard: {
    marginTop: 16,
    marginBottom: 16,
  },
  terminosContainer: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  filaTerminos: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    minHeight: 44,
  },
  checkboxText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "500",
  },
  enlaceInline: {
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  enlacesContainer: {
    marginLeft: 38,
    gap: 10,
    alignItems: "flex-start",
  },
  linkText: {
    fontSize: 13,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  bottomContainer: {
    marginTop: 20,
    gap: 8,
  },
  botonFinal: {
    minHeight: 58,
  },
  mensajeFinal: {
    textAlign: "center",
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 8,
  },
});
