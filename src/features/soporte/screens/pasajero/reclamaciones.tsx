import { useAuthStore } from "@/features/autenticacion/store/authStore";
import { useUserId } from "@/features/autenticacion/hooks/useAuth";
import { formatearFechaHora } from "@/shared/utils/formato";
import { leerConstancia, PLAZO_RECLAMACIONES, prepararReclamacion, type TipoDocumento, type TipoReclamacion } from "../../utils/reclamacionPasajero";
import { usePerfilPasajero } from "@/features/pasajeros/hooks/use-perfil-pasajero";
import { invocarEdgeFunction } from "@/shared/api/supabase";
import { BotonPrincipal } from "@/shared/components/ui";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FormularioReclamacion } from "./FormularioReclamacion";
import { styles } from "./reclamaciones.styles";

export default function PantallaLibroReclamaciones() {
  const usuario = useUserId();
  return <LibroReclamaciones key={usuario ?? "publico"} usuario={usuario} />;
}

function LibroReclamaciones({ usuario }: { usuario: string | null }) {
  const insets = useSafeAreaInsets();
  const { colores } = useAltokkeTheme();
  const { perfil } = usePerfilPasajero();

  const [nombreEditado, setNombreCompleto] = useState<string>();
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento>("DNI");
  const [documentoEditado, setNumeroDocumento] = useState<string>();
  const [telefonoEditado, setTelefono] = useState<string>();
  const [correoEditado, setEmail] = useState<string>();
  const nombreCompleto = nombreEditado ?? perfil?.nombreCompleto ?? "";
  const numeroDocumento = documentoEditado ?? perfil?.dni ?? "";
  const telefono = telefonoEditado ?? perfil?.telefono ?? "";
  const email = correoEditado ?? perfil?.correo ?? "";
  const [direccion, setDireccion] = useState("");
  const [tipo, setTipo] = useState<TipoReclamacion>("reclamo");
  const [montoReclamado, setMontoReclamado] = useState("");
  const [detalle, setDetalle] = useState("");
  const [pedido, setPedido] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [constancia, setConstancia] = useState<(NonNullable<ReturnType<typeof leerConstancia>> & { correo: string }) | null>(null);
  const bloqueada = useRef(false);
  const revision = useRef(0);
  useEffect(() => () => { revision.current++; }, []);

  const enviarReclamacion = async () => {
    if (bloqueada.current || constancia) return;
    const resultado = prepararReclamacion({ tipoReclamo: tipo, tipoDoc: tipoDocumento, numDoc: numeroDocumento,
      nombreCompleto, email, telefono, direccion, montoReclamado, descripcionHechos: detalle, pedidoConcreto: pedido });
    if (!resultado.datos) {
      Alert.alert("Revisa el formulario", resultado.error);
      return;
    }

    const turno = revision.current;
    const vigente = () => turno === revision.current && useAuthStore.getState().userId === usuario;
    if (!vigente()) return;
    bloqueada.current = true;
    setEnviando(true);
    try {
      const respuesta = leerConstancia(await invocarEdgeFunction<unknown>("registrar-reclamacion", resultado.datos));
      if (!respuesta) throw new Error("Constancia sin confirmar");
      if (vigente()) setConstancia({ ...respuesta, correo: resultado.datos.email });
    } catch (error) {
      if (!vigente()) return;
      const estado = error && typeof error === "object" && "status" in error ? error.status : null;
      Alert.alert("No se pudo confirmar el registro", estado === 429
        ? "Alcanzaste el límite de envíos. Espera antes de intentarlo de nuevo."
        : "Conservamos tu formulario. Si ya lo enviaste, verifica primero si recibiste una constancia.");
    } finally {
      bloqueada.current = false;
      if (vigente()) setEnviando(false);
    }
  };

  if (constancia) {
    return (
      <View
        style={[
          styles.pantalla,
          { backgroundColor: colores.fondo, paddingTop: insets.top + 20 },
        ]}
      >
        <ScrollView contentContainerStyle={styles.contenidoConfirmacion}>
          <View
            style={[styles.iconoExito, { backgroundColor: colores.exitoFondo }]}
          >
            <Ionicons
              name="checkmark-done-circle"
              size={56}
              color={colores.exitoTexto}
            />
          </View>
          <Text style={[styles.tituloConfirmacion, { color: colores.texto }]}>
            Hoja de Reclamación Registrada
          </Text>
          <Text
            style={[
              styles.subtituloConfirmacion,
              { color: colores.secundario },
            ]}
          >
            Conforme a la Ley N° 29571 (Código de Protección y Defensa del
            Consumidor) y D.S. N° 011-2011-PCM.
          </Text>
          <View
            style={[
              styles.tarjetaCodigo,
              {
                backgroundColor: colores.superficie,
                borderColor: colores.linea,
              },
            ]}
          >
            <Text
              style={[styles.etiquetaCodigo, { color: colores.secundario }]}
            >
              CÓDIGO DE RECLAMACIÓN
            </Text>
            <Text style={[styles.valorCodigo, { color: colores.exitoTexto }]}>
              {constancia.codigo}
            </Text>
            <Text style={[styles.avisoPlazo, { color: colores.texto }]}>
              {PLAZO_RECLAMACIONES}
              {"\n"}
              <Text style={{ fontWeight: "700" }}>{constancia.correo}</Text>
            </Text>
          </View>
          {constancia.id && <Text style={{ color: colores.texto }}>Identificador {constancia.id}</Text>}
          {constancia.fecha && <Text style={{ color: colores.texto }}>{formatearFechaHora(new Date(constancia.fecha))}</Text>}
          <BotonPrincipal
            titulo="Volver al inicio"
            onPress={() => router.replace("/(pasajero)/mapa")}
            estilo={{ marginTop: 24 }}
          />
        </ScrollView>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.pantalla, { backgroundColor: colores.fondo }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View
        style={[
          styles.cabecera,
          { paddingTop: insets.top + 10, borderBottomColor: colores.linea },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          style={styles.botonVolver}
        >
          <Ionicons name="arrow-back" size={24} color={colores.texto} />
        </Pressable>
        <Text style={[styles.tituloCabecera, { color: colores.texto }]}>
          Libro de Reclamaciones
        </Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.contenidoFormulario,
          { paddingBottom: insets.bottom + 30 },
        ]}
      >
        <FormularioReclamacion
          tipo={tipo}
          setTipo={setTipo}
          nombreCompleto={nombreCompleto}
          setNombreCompleto={setNombreCompleto}
          tipoDocumento={tipoDocumento}
          setTipoDocumento={(nuevo) => {
            if (tipoDocumento !== nuevo) setNumeroDocumento("");
            setTipoDocumento(nuevo);
          }}
          numeroDocumento={numeroDocumento}
          setNumeroDocumento={setNumeroDocumento}
          telefono={telefono}
          setTelefono={setTelefono}
          email={email}
          setEmail={setEmail}
          direccion={direccion}
          setDireccion={setDireccion}
          montoReclamado={montoReclamado}
          setMontoReclamado={setMontoReclamado}
          detalle={detalle}
          setDetalle={setDetalle}
          pedido={pedido}
          setPedido={setPedido}
          enviando={enviando}
          enviarReclamacion={enviarReclamacion}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
