import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SectionList,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";

import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { useDocumentosConductor } from "@/features/conductores/hooks/use-documentos-conductor";
import { ETIQUETAS_DOCUMENTOS, type DocumentoConductor } from "@/features/conductores/services/documentosConductorService";
import { seleccionarDocumentoKyc } from "@/features/conductores/services/seleccionarDocumentoKyc";
import { fechaActualKyc, type TipoDocumento } from "@/shared/utils/storageService";
import { useTemaConductor } from "@/features/conductores/theme/temaConductor";
import { crearEstilos } from "./documentos.styles";
import { AvisoInformativo } from "@/shared/components/ui";
import { mapearErrorDatabase } from "@/shared/utils/erroresDatabase";

const TIPOS_KYC: TipoDocumento[] = [
  "DNI_FRONTAL", "DNI_POSTERIOR", "SELFIE", "LICENCIA", "SOAT", "ANTECEDENTES",
];

const ESTADOS_DOCUMENTO: Record<string, string> = {
  pendiente: "En revisión",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
};

type FilaDocumento = DocumentoConductor | TipoDocumento;

export default function DocumentosConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);

  const {
    documentos,
    cargando,
    error,
    recargar,
    obtenerUrlDocumento,
    subirDocumento,
  } = useDocumentosConductor();

  const [documentoAbiertoId, setDocumentoAbiertoId] =
    useState<string | null>(null);
  const [subiendo, setSubiendo] = useState<TipoDocumento | null>(null);
  const operacionEnCurso = useRef(false);
  const hoy = fechaActualKyc();
  const docsPorTipo = new Map(documentos.map((doc) => [doc.tipo, doc]));
  const dniHistorico = docsPorTipo.has("DNI") && !docsPorTipo.has("DNI_FRONTAL") && !docsPorTipo.has("DNI_POSTERIOR");
  const faltantes = TIPOS_KYC.filter((tipo) =>
    !docsPorTipo.has(tipo) && !(dniHistorico && docsPorTipo.get("DNI")?.estado === "aprobado" &&
      (tipo === "DNI_FRONTAL" || tipo === "DNI_POSTERIOR"))
  );
  const vencido = (doc: DocumentoConductor) => Boolean(doc.vencimiento && doc.vencimiento < hoy);
  const secciones = [];
  if (documentos.length > 0) {
    secciones.push({ key: "registrados", titulo: "Documentos registrados", data: documentos });
  }
  if (!cargando && !error && faltantes.length > 0) {
    secciones.push({ key: "faltantes", titulo: "Documentos por adjuntar", data: faltantes });
  }

  const adjuntar = async (tipo: TipoDocumento) => {
    if (operacionEnCurso.current) return;
    operacionEnCurso.current = true;
    setSubiendo(tipo);
    try {
      const soloImagen = ["DNI_FRONTAL", "DNI_POSTERIOR", "SELFIE"].includes(tipo);
      const archivo = await seleccionarDocumentoKyc(soloImagen);
      if (archivo) {
        await subirDocumento({ tipo, archivo });
        Alert.alert("Documento enviado", "La nueva versión está pendiente de revisión.");
      }
    } catch (err) {
      Alert.alert("No se pudo subir el documento",
        mapearErrorDatabase(err, err instanceof Error ? err.message : "Comprueba tu conexión e inténtalo nuevamente."));
    } finally {
      operacionEnCurso.current = false;
      setSubiendo(null);
    }
  };

  const abrirDocumento = async (documento: DocumentoConductor) => {
    if (documentoAbiertoId) return;

    setDocumentoAbiertoId(documento.id);

    try {
      // Primero solicitamos una URL temporal a Supabase.
      const url = await obtenerUrlDocumento(documento.ruta);

      // Abrimos el archivo utilizando el navegador del dispositivo.
      await WebBrowser.openBrowserAsync(url);
    } catch (err: unknown) {
      console.error("Error al abrir documento:", err);

      Alert.alert(
        "No se pudo abrir el documento",
        mapearErrorDatabase(err, err instanceof Error
          ? err.message
          : "Comprueba tu conexión e inténtalo nuevamente.")
      );
    } finally {
      setDocumentoAbiertoId(null);
    }
  };

  const fechaDocumento = (fecha: string) => {
    const fechaValida = new Date(fecha);

    if (Number.isNaN(fechaValida.getTime())) {
      return "Fecha no disponible";
    }

    return fechaValida.toLocaleDateString("es-PE", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  }

  return (
    <View style={styles.container}>
      <CabeceraConductor titulo="Documentos" mostrarAtras compacta />

      <SectionList<FilaDocumento, { titulo: string }>
        sections={secciones}
        keyExtractor={(item) => typeof item === "string" ? item : item.id}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.scroll}
        ItemSeparatorComponent={() => <View style={styles.separadorItem} />}
        renderSectionHeader={({ section }) => <Text style={styles.seccionTitulo}>{section.titulo}</Text>}
        ListHeaderComponent={(
          <View style={styles.encabezadoLista}>
            <View style={styles.encabezadoCard}>
              <View style={styles.iconoPrincipal}>
                <Ionicons
                  name="folder-open-outline"
                  size={28}
                  color={c.primario}
                />
              </View>

              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.tituloPrincipal}>
                  Mi documentación
                </Text>

                <Text style={styles.descripcionPrincipal}>
                  Consulta los documentos que registraste en tu cuenta.
                  Puedes abrirlos para visualizar su contenido.
                </Text>
              </View>
            </View>

            {cargando && documentos.length === 0 && (
              <View style={styles.estadoContainer}>
                <ActivityIndicator size="large" color={c.primario} />
                <Text style={styles.estadoTexto}>
                  Cargando tus documentos...
                </Text>
              </View>
            )}

            {!cargando && error && documentos.length === 0 && (
              <View style={styles.estadoContainer}>
                <Ionicons
                  name="cloud-offline-outline"
                  size={38}
                  color={c.error}
                />

                <Text style={styles.estadoTitulo}>
                  No pudimos cargar tus documentos
                </Text>

                <Text style={styles.estadoTexto}>
                  Intenta nuevamente cuando tengas conexión.
                </Text>

                <Pressable
                  style={styles.botonReintentar}
                  onPress={() => void recargar()}
                >
                  <Ionicons
                    name="refresh-outline"
                    size={18}
                    color="#FFFFFF"
                  />
                  <Text style={styles.botonReintentarTexto}>
                    Reintentar
                  </Text>
                </Pressable>
              </View>
            )}

            {!cargando && !error && documentos.length === 0 && (
              <View style={styles.estadoContainer}>
                <Ionicons
                  name="alert-circle-outline"
                  size={42}
                  color={c.error}
                />

                <Text style={styles.estadoTitulo}>
                  No se pudo encontrar tu documentación
                </Text>

                <Text style={styles.estadoTexto}>
                  No encontramos documentos asociados a tu cuenta.
                  Actualiza la información o comunícate con soporte.
                </Text>

                <Pressable
                  style={styles.botonReintentar}
                  onPress={() => void recargar()}
                >
                  <Ionicons
                    name="refresh-outline"
                    size={18}
                    color="#FFFFFF"
                  />
                  <Text style={styles.botonReintentarTexto}>
                    Volver a intentar
                  </Text>
                </Pressable>
              </View>
            )}

          </View>
        )}
        renderItem={({ item }) => {
          if (typeof item === "string") {
            return (
              <Pressable accessibilityRole="button" style={styles.item} disabled={subiendo !== null}
                onPress={() => void adjuntar(item)}>
                <Text style={styles.itemTitulo}>
                  {subiendo === item ? "Enviando…" : ETIQUETAS_DOCUMENTOS[item]}
                </Text>
              </Pressable>
            );
          }
          const documento = item;
          const abriendo = documentoAbiertoId === documento.id;
          const esPdf = documento.formato === "pdf";
          const estaVencido = vencido(documento);
          const tipo = documento.tipo;

          return (
            <View>
              <Pressable
                disabled={documentoAbiertoId !== null}
                style={({ pressed }) => [
                  styles.item,
                  pressed && styles.itemPresionado,
                  documentoAbiertoId !== null && !abriendo && styles.itemDeshabilitado,
                ]}
                onPress={() => void abrirDocumento(documento)}
              >
                <View style={styles.iconoDocumento}>
                  <Ionicons
                    name={esPdf ? "document-text-outline" : "image-outline"}
                    size={25}
                    color={c.primario}
                  />
                </View>
                <View style={styles.informacion}>
                  <Text style={styles.itemTitulo}>{documento.titulo}</Text>
                  <Text style={styles.itemDescripcion}>
                    {esPdf ? "Archivo PDF" : "Archivo de imagen"}
                    {" ? "}
                    {fechaDocumento(documento.fechaSubida)}
                  </Text>
                  <Text style={styles.itemDescripcion}>
                    {estaVencido ? "Vencido" : ESTADOS_DOCUMENTO[documento.estado] ?? "Estado no disponible"}
                    {documento.vencimiento ? " ? Vence " + documento.vencimiento.split("-").reverse().join("/") : ""}
                    {documento.motivo ? " ? " + documento.motivo : ""}
                  </Text>
                </View>
                {abriendo ? (
                  <ActivityIndicator color={c.primario} />
                ) : (
                  <Ionicons name="eye-outline" size={22} color={c.primario} />
                )}
              </Pressable>
              {tipo !== "DNI" && (documento.estado === "rechazado" || estaVencido) && (
                <Pressable
                  accessibilityRole="button"
                  style={styles.item}
                  disabled={subiendo !== null}
                  onPress={() => void adjuntar(tipo)}
                >
                  <Text style={styles.itemTitulo}>
                    {subiendo === tipo ? "Enviando?" : "Reemplazar " + documento.titulo}
                  </Text>
                </Pressable>
              )}
            </View>
          );
        }}
        ListFooterComponentStyle={styles.pie}
        ListFooterComponent={(
          <AvisoInformativo
            icono="shield-checkmark-outline"
            texto="Tus documentos son privados y solo pueden visualizarse mediante enlaces temporales autorizados."
            variante="claro"
          />
        )}
      />
    </View>
  );
}
