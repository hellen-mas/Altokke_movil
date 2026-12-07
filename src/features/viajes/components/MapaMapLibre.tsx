import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import type { MapaBaseProps, PuntoMapa } from "@/features/viajes/types/tiposMapa";

const ZOOM_INICIAL = 15;
const SIN_CONDUCTORES: PuntoMapa[] = [];

// OpenStreetMap bloquea las peticiones sin "Referer". Con baseUrl el WebView
// trata la página como si viniera de esta dirección y lo envía.
const URL_BASE = "https://altokke.app/";

// Página web con MapLibre (mapa vectorial de OpenFreeMap, sin clave).
// OJO: MapLibre usa [longitud, latitud], al revés que nuestro PuntoMapa.
function crearHtml(centro: PuntoMapa, colorPrimario: string, colorError: string) {
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" />
  <script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
  <style>
    html, body, #mapa { margin: 0; height: 100%; background: #EAF0EC; }
    .halo { width: 56px; height: 56px; border-radius: 28px; display: flex;
      align-items: center; justify-content: center; background: rgba(47, 174, 115, 0.22); }
    .punto { width: 14px; height: 14px; border-radius: 10px; border: 3px solid #FFFFFF;
      background: ${colorPrimario}; }
    .halo-gps { width: 42px; height: 42px; border-radius: 21px; display: flex;
      align-items: center; justify-content: center; background: rgba(37, 99, 235, 0.15); }
    .punto-gps { width: 10px; height: 10px; border-radius: 8px; border: 3px solid #FFFFFF;
      background: #2563EB; }
    .moto { width: 22px; height: 22px; border-radius: 11px; display: flex;
      align-items: center; justify-content: center;
      background: #047857; border: 2.5px solid #FFFFFF; box-shadow: 0 2px 5px rgba(0,0,0,0.35); }
    .moto-centro { width: 8px; height: 8px; border-radius: 4px; background: #FFFFFF; }
  </style>
</head>
<body>
  <div id="mapa"></div>
  <script>
    function avisar(mensaje) {
      window.ReactNativeWebView.postMessage(JSON.stringify(mensaje));
    }

    function crearElemento(clase, interior) {
      const elemento = document.createElement("div");
      elemento.className = clase;
      if (interior) elemento.appendChild(interior);
      return elemento;
    }

    const mapa = new maplibregl.Map({
      container: "mapa",
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [${centro.longitude}, ${centro.latitude}],
      zoom: ${ZOOM_INICIAL},
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    mapa.touchZoomRotate.disableRotation();

    let cargado = false;
    let datosPendientes = null;
    let interactivo = true;
    let ultimoEncuadre = [];
    let encuadreManual = false;
    const marcadores = new Map();
    mapa.on("dragstart", function () { encuadreManual = true; });
    mapa.on("zoomstart", function (evento) {
      if (evento.originalEvent) encuadreManual = true;
    });

    function aLngLat(punto) {
      return [punto.longitude, punto.latitude];
    }

    function actualizarMarcador(clave, punto, crearOpciones) {
      const anterior = marcadores.get(clave);
      if (!punto) {
        if (anterior) anterior.remove();
        marcadores.delete(clave);
      } else if (anterior) {
        const posicion = anterior.getLngLat();
        if (posicion.lng !== punto.longitude || posicion.lat !== punto.latitude) {
          anterior.setLngLat(aLngLat(punto));
        }
      } else {
        marcadores.set(clave, new maplibregl.Marker(crearOpciones()).setLngLat(aLngLat(punto)).addTo(mapa));
      }
    }

    window.ajustarMargen = function (margen) {
      mapa.setPadding({ top: 0, left: 0, right: 0, bottom: margen });
      const control = document.querySelector(".maplibregl-ctrl-bottom-right");
      if (control?.style) control.style.bottom = margen + "px";
    };

    // React Native llama a esta función cada vez que cambian las props
    window.actualizar = function (datos) {
      if (!cargado) {
        datosPendientes = datos;
        return;
      }

      interactivo = datos.interactivo;
      const gestos = [mapa.dragPan, mapa.scrollZoom, mapa.touchZoomRotate, mapa.doubleClickZoom];
      gestos.forEach(function (gesto) {
        if (interactivo) gesto.enable();
        else gesto.disable();
      });
      mapa.touchZoomRotate.disableRotation();

      const conductores = new Set();
      datos.conductores.forEach(function (punto) {
        const clave = "moto:" + punto.latitude + "," + punto.longitude;
        conductores.add(clave);
        actualizarMarcador(clave, punto, function () {
          return { element: crearElemento("moto", crearElemento("moto-centro")) };
        });
      });
      for (const clave of marcadores.keys()) {
        if (clave.startsWith("moto:") && !conductores.has(clave)) actualizarMarcador(clave, null);
      }

      actualizarMarcador("destino", datos.destino, function () { return { color: "${colorError}" }; });
      actualizarMarcador("origen", datos.origen || datos.centro, function () {
        return { element: crearElemento("halo", crearElemento("punto")) };
      });
      actualizarMarcador("gps", datos.ubicacionActual, function () {
        return { element: crearElemento("halo-gps", crearElemento("punto-gps")) };
      });

      const ruta = datos.ruta && datos.ruta.length > 1 ? datos.ruta.map(aLngLat) : [];
      mapa.getSource("ruta").setData({
        type: "Feature",
        geometry: { type: "LineString", coordinates: ruta },
      });

      // Cuando hay origen y destino, se encuadra la ruta completa (solo si cambiaron)
      if (datos.origen && datos.destino) {
        const encuadre = [aLngLat(datos.origen), ...ruta, aLngLat(datos.destino)];
        const cambio = encuadre.length !== ultimoEncuadre.length ||
          encuadre.some(function (punto, i) {
            return punto[0] !== ultimoEncuadre[i][0] || punto[1] !== ultimoEncuadre[i][1];
          });
        if (cambio && !encuadreManual) {
          ultimoEncuadre = encuadre;
          const limites = new maplibregl.LngLatBounds();
          encuadre.forEach(function (punto) { limites.extend(punto); });
          mapa.fitBounds(limites, {
            padding: { top: 70, right: 60, bottom: 70, left: 60 },
            maxZoom: 16,
          });
        }
      } else {
        ultimoEncuadre = [];
      }
    };

    window.centrar = function (punto) {
      encuadreManual = false;
      mapa.easeTo({ center: aLngLat(punto), zoom: ${ZOOM_INICIAL}, duration: 400 });
    };

    mapa.on("load", function () {
      mapa.addSource("ruta", {
        type: "geojson",
        data: { type: "Feature", geometry: { type: "LineString", coordinates: [] } },
      });
      mapa.addLayer({
        id: "ruta",
        type: "line",
        source: "ruta",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "${colorPrimario}", "line-width": 5 },
      });

      cargado = true;
      if (datosPendientes) window.actualizar(datosPendientes);
      avisar({ tipo: "listo" });
    });

    // Mantener presionado medio segundo sin mover el dedo = seleccionar punto
    let temporizador = null;
    let inicioToque = null;

    function cancelarPresion() {
      clearTimeout(temporizador);
      temporizador = null;
    }

    mapa.on("touchstart", function (evento) {
      cancelarPresion();
      if (!interactivo || evento.originalEvent.touches.length !== 1) return;

      inicioToque = evento.point;
      const lugar = evento.lngLat;
      temporizador = setTimeout(function () {
        avisar({ tipo: "puntoSeleccionado", latitude: lugar.lat, longitude: lugar.lng });
      }, 500);
    });

    mapa.on("touchmove", function (evento) {
      if (inicioToque && evento.point.dist(inicioToque) > 10) cancelarPresion();
    });
    mapa.on("touchend", cancelarPresion);
    mapa.on("touchcancel", cancelarPresion);
    mapa.on("movestart", cancelarPresion);
  </script>
</body>
</html>`;
}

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
  const [html] = useState(() => crearHtml(centro, colores.primario, colores.error));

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
