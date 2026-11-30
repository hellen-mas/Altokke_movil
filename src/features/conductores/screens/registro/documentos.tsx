import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { useRegistroConductor } from "@/features/conductores/store/registroConductorStore";
import { DocumentoArchivo } from "@/features/conductores/components/DocumentoArchivo";
import { BotonPrincipal, BotonVolverPaso, IndicadorPasos } from "@/shared/components/ui";
import { EncabezadoPagina } from "@/shared/components/ui/EncabezadoPagina";
import { Ionicons } from "@expo/vector-icons";
import { paletaColores } from "@/shared/theme/paletaColores";
import { seleccionarDocumentoKyc } from "@/features/conductores/services/seleccionarDocumentoKyc";

import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useRef, useState } from "react";

import {
    Alert,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ARCHIVOS = [
    { campo: "licenciaConducir", nombre: "Licencia de conducir", icono: "id-card-outline", requerido: true },
    { campo: "soat", nombre: "SOAT", icono: "shield-checkmark-outline", requerido: true },
    { campo: "antecedentesPenales", nombre: "Antecedentes penales", icono: "document-text-outline", requerido: true },
    { campo: "tarjetaPropiedad", nombre: "Tarjeta de propiedad", icono: "document-text-outline", requerido: true },
    { campo: "fotoVehiculo", nombre: "Foto del vehículo (opcional)", icono: "camera-outline", requerido: false },
    { campo: "documentoAdicional", nombre: "Documento adicional (opcional)", icono: "attach-outline", requerido: false },
] as const;
const ARCHIVOS_REQUERIDOS = ARCHIVOS.filter((archivo) => archivo.requerido);

export default function DocumentosConductor() {
  const { colores, esOscuro } = useAltokkeTheme();
    const formulario = useRegistroConductor();

    const [seleccionando, setSeleccionando] = useState(false);
    const seleccionEnCurso = useRef(false);

    // 1. selector_documentos - permite subir pdf o foto
    const seleccionarArchivo = async(campo: (typeof ARCHIVOS)[number]["campo"]) => {
        if (seleccionEnCurso.current) return;

        seleccionEnCurso.current = true;
        setSeleccionando(true);

        try {
            const documento = await seleccionarDocumentoKyc(campo === "fotoVehiculo");
            if (documento) formulario.actualizarFormulario({ [campo]: documento });
        } catch (error) {
            Alert.alert(
                "No se pudo adjuntar",
                error instanceof Error ? error.message : "Inténtalo nuevamente."
            );
        } finally {
            seleccionEnCurso.current = false;
            setSeleccionando(false);
        }
    };

    const documentosCompletados = ARCHIVOS_REQUERIDOS.filter(({ campo }) => formulario[campo]).length;

    const continuar = () => {
        if (seleccionEnCurso.current) return;

        if (documentosCompletados !== ARCHIVOS_REQUERIDOS.length) {
            return Alert.alert("Documentos pendientes", "Debes subir todos los documentos requeridos para continuar.");
        }
        router.push("/registro-conductor/vehiculo");
    };

    return (
        <SafeAreaView
            style={[styles.areaSegura, { backgroundColor: colores.fondo }]}
            edges={["top", "bottom"]}
        >
            <StatusBar style={esOscuro ? "light" : "dark"}/>
                <ScrollView
                    contentContainerStyle={[styles.scrollContent, { backgroundColor: colores.fondo }]}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    <EncabezadoPagina
                        titulo={"Tus "}
                        tituloDestacado="documentos"
                        descripcion="Adjunta los documentos requeridos"
                        variante={esOscuro ? "oscuro" : "claro"}
                    />

                    <IndicadorPasos
                        pasoActual={4}
                        totalPasos={5}
                        variante={esOscuro ? "oscuro" : "claro"}
                    />

                    {/* Documentos */}
                    <View style={styles.documentosContainer}>
                        <View style={styles.filaSeccion}>
                            <Text style={[styles.tituloSeccion, { color: colores.texto }]}>
                            Documentos requeridos
                            </Text>

                            <Text style={[styles.contador, { color: colores.exitoTexto }]}>
                            {documentosCompletados} de {ARCHIVOS_REQUERIDOS.length}
                            </Text>
                        </View>

                        {ARCHIVOS.map(({ campo, icono, nombre }) => (
                            <DocumentoArchivo
                                key={campo}
                                titulo={nombre}
                                icono={icono}
                                archivo={formulario[campo]}
                                onPress={() => seleccionarArchivo(campo)}
                                deshabilitado={seleccionando}
                            />
                        ))}
                    </View>
                    
                    <View style={styles.consejo}>
                        <Ionicons
                            name="information-circle-outline"
                            size={17}
                            color={colores.secundario}
                        />
                        <Text style={[styles.consejoTexto, { color: colores.secundario }]}>
                            Archivos legibles y vigentes. PDF, JPG o PNG.
                        </Text>
                    </View>

                    <View style={styles.navegacion}>
                        <BotonPrincipal
                            titulo="Continuar"
                            mostrarIcono
                            icono="arrow-forward"
                            onPress={continuar}
                            disabled={seleccionando}
                        />

                        <BotonVolverPaso />
                    </View>
                </ScrollView>
        </SafeAreaView>
        
    )
}

const styles = StyleSheet.create ({
  areaSegura: {
    flex: 1,
    backgroundColor: paletaColores.fondoClaro,
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: paletaColores.fondoClaro,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 36,
  },
  encabezado: {
    marginTop: 6,
    marginBottom: 8,
  },
  documentosContainer: {
    width: "100%",
    gap: 12,
    marginTop: 16,
  },
  filaSeccion: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  tituloSeccion: {
    color: paletaColores.textoClaro,
    fontSize: 15,
    fontWeight: "700",
  },
  contador: {
    color: paletaColores.primaryHover,
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  consejo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 3,
    marginTop: 18,
  },
  consejoTexto: {
    flex: 1,
    color: paletaColores.textoSecundarioClaro,
    fontSize: 12,
    lineHeight: 18,
  },
  navegacion: {
    marginTop: "auto",
    paddingTop: 28,
    gap: 12,
  },
  botonVolver: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 44,
  },
  textoVolver: {
    color: paletaColores.textoSecundarioClaro,
    fontSize: 14,
    fontWeight: "600",
  },
})
