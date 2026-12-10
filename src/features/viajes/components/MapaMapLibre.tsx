import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import type { MapaBaseProps, PuntoMapa } from "@/features/viajes/types/tiposMapa";

import { crearHtmlMapaLibre } from "./mapaMapLibreHtml";
const SIN_CONDUCTORES: PuntoMapa[] = [];

// OpenStreetMap bloquea las peticiones sin "Referer". Con baseUrl el WebView
// trata la página como si viniera de esta dirección y lo envía.
const URL_BASE = "https://altokke.app/";

export function MapaMapLibre({
  centro,
  origen,
  ubicacionActual,
  onSeleccionarPunto,
  destino,
  ruta,
  conductores = SIN_CONDUCTORES,
  interactivo = true,
  margenInferior = 0,
  style,
  onError,
}: MapaBaseProps) {
  const { colores } = useAltokkeTheme();
  const webviewRef = useRef<WebView<object>>(null);
  const onErrorRef = useRef(onError);
  const [intento, setIntento] = useState(0);
  const [listo, setListo] = useState(false);
  const [errorCarga, setErrorCarga] = useState(false);
  const posicionPasajero = ubicacionActual ?? origen ?? centro;

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    if (listo) return;
    const timer = setTimeout(() => {
      if (!listo) {
        setErrorCarga(true);
        onErrorRef.current?.();
      }
    }, 12000);

    return () => clearTimeout(timer);
  }, [listo, intento]);

  const reintentarCarga = () => {
    setErrorCarga(false);
    setListo(false);
    setIntento((valor) => valor + 1);
    webviewRef.current?.reload();
  };

  // El HTML se crea una sola vez: si cambiara, el WebView recargaría todo el mapa.
  // Los cambios posteriores se envían con injectJavaScript.
  const [html] = useState(() => crearHtmlMapaLibre(centro, colores.primario, colores.error));

  const fuente = useMemo(() => ({ html, baseUrl: URL_BASE }), [html]);
  const datos = useMemo(() => JSON.stringify({
    centro,
    origen,
    ubicacionActual,
    destino,
    ruta,
    conductores,
    interactivo,
  }), [centro, origen, ubicacionActual, destino, ruta, conductores, interactivo]);

  useEffect(() => {
    if (!listo) return;

    webviewRef.current?.injectJavaScript(`window.actualizar(${datos}); true;`);
  }, [listo, datos]);

  useEffect(() => {
    if (listo) webviewRef.current?.injectJavaScript(`window.ajustarMargen(${margenInferior}); true;`);
  }, [listo, margenInferior]);

  const centrarEnPasajero = () => {
    webviewRef.current?.injectJavaScript(
      `window.centrar(${JSON.stringify(posicionPasajero)}); true;`,
    );
  };

  const recibirMensaje = (evento: WebViewMessageEvent) => {
    try {
      const mensaje: { tipo?: unknown; latitude?: unknown; longitude?: unknown } | null = JSON.parse(evento.nativeEvent.data);

      if (mensaje?.tipo === "listo") {
        setListo(true);
        setErrorCarga(false);
      } else if (mensaje?.tipo === "puntoSeleccionado" && interactivo &&
        typeof mensaje.latitude === "number" && typeof mensaje.longitude === "number" &&
        Math.abs(mensaje.latitude) <= 90 && Math.abs(mensaje.longitude) <= 180) {
        onSeleccionarPunto?.({
          latitude: mensaje.latitude,
          longitude: mensaje.longitude,
        });
      }
    } catch {
      console.warn("El mapa devolvió un mensaje con formato inválido.");
    }
  };

  return (
    <View style={[styles.contenedor, style]}>
      <WebView<object>
        ref={webviewRef}
        source={fuente}
        originWhitelist={["*"]}
        onMessage={recibirMensaje}
        onError={() => {
          setErrorCarga(true);
          onErrorRef.current?.();
        }}
        onHttpError={() => {
          setErrorCarga(true);
        }}
        overScrollMode="never"
        // Dentro de un ScrollView, deja que el dedo mueva el mapa y no la página
        nestedScrollEnabled
        style={styles.webview}
      />

      {errorCarga && (
        <View style={[styles.capaError, { backgroundColor: colores.superficie }]}>
          <Ionicons name="cloud-offline-outline" size={36} color={colores.secundario} />
          <Text style={[styles.textoError, { color: colores.texto }]}>
            No se pudo cargar el mapa
          </Text>
          <Text style={[styles.subtextoError, { color: colores.secundario }]}>
            Verifica tu conexión a internet o activa tus datos móviles.
          </Text>
          <Pressable
            style={[styles.botonReintentar, { backgroundColor: colores.primario }]}
            onPress={reintentarCarga}
          >
            <Text style={styles.textoBotonReintentar}>Reintentar conexión</Text>
          </Pressable>
        </View>
      )}

      <Pressable
        style={[
          styles.botonCentrar,
          {
            backgroundColor: colores.superficie,
            borderColor: colores.linea,
          },
        ]}
        onPress={centrarEnPasajero}
      >
        <Ionicons name="locate" size={22} color={colores.primario} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    overflow: "hidden",
    backgroundColor: "#EAF0EC",
  },

  webview: {
    flex: 1,
    backgroundColor: "#EAF0EC",
  },

  capaError: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 8,
  },

  textoError: {
    fontSize: 16,
    fontWeight: "700",
    marginTop: 8,
    textAlign: "center",
  },

  subtextoError: {
    fontSize: 13,
    textAlign: "center",
    marginBottom: 12,
  },

  botonReintentar: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },

  textoBotonReintentar: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },

  botonCentrar: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
  },
});
