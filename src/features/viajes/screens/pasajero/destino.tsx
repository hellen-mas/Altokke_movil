
import { CabeceraFlujoViaje } from "@/features/viajes/components/CabeceraFlujoViaje";
import { EstadoRecuperacionViaje } from "@/features/viajes/components/EstadoRecuperacionViaje";
import { MapaBase } from "@/features/viajes/components/MapaBase";
import { ModalDivulgacionUbicacion } from "@/shared/components/ui/ModalDivulgacionUbicacion";
import {
  Lugar,
  CENTRO_BAGUA,
  LUGARES_BAGUA,
  ORIGEN_EJEMPLO,
} from "@/features/viajes/constants/pasajero";
import { useViaje } from "@/features/viajes/context/ViajeContext";
import { usePerfilPasajero } from "@/features/pasajeros/hooks/use-perfil-pasajero";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import {
  buscarLugares,
  coordenadasValidas,
  leerCoordenadas,
  ErrorBusqueda,
  obtenerDireccionInversa,
} from "@/features/viajes/services/geocodingService";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Keyboard, View } from "react-native";
import * as Location from "expo-location";
import type { PuntoMapa } from "../../types/tiposMapa";
import type BottomSheet from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ESPACIO_OCULTO_PANEL } from "@/features/viajes/components/PanelDeslizableViaje";
import { useOrigenActual } from "../../hooks/use-origen-actual";
import { distanciaKm } from "@/features/viajes/utils/viaje";
import { useViajeStore } from "@/features/viajes/store/viajeStore";
import { PanelSeleccionDestino } from "./PanelSeleccionDestino";
import { styles } from "./destino.styles";

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function filtrarLugares(busqueda: string, listaBase: Lugar[]) {
  const termino = normalizar(busqueda);

  if (!termino) return listaBase;

  return listaBase.filter(
    (lugar) =>
      normalizar(lugar.nombre).includes(termino) ||
      normalizar(lugar.detalle).includes(termino),
  );
}

export default function PantallaDestino() {
  const { colores } = useAltokkeTheme();
  // Alto que tapa el panel; el mapa lo usa para centrarse en la parte visible.
  const [margenMapa, setMargenMapa] = useState(0);
  // Parte de la lista escondida bajo la pantalla según la posición del panel.
  const [espacioOculto, setEspacioOculto] = useState(ESPACIO_OCULTO_PANEL);
  const { origen, setOrigen, destino, setDestino, recuperacion, versionCuenta } = useViaje();
  const { perfil, error: errorFavoritos, recargar: recargarFavoritos } = usePerfilPasajero();
  const [busqueda, setBusqueda] = useState(destino?.nombre ?? "");
  const { editar } = useLocalSearchParams<{ editar?: string }>();
  const [editandoOrigen, setEditandoOrigen] = useState(editar === "origen");
  const [busquedaOrigen, setBusquedaOrigen] = useState("");
  const [consultaRemota, setConsultaRemota] = useState<{ clave: string; lugares: Lugar[]; error?: string; reintentar?: boolean }>();
  const [intento, setIntento] = useState(0);
  const panelRef = useRef<BottomSheet>(null);
  const expandirPanel = () => {
    panelRef.current?.snapToIndex(1);
  };

  const { mostrarDivulgacion, aceptarDivulgacion, rechazarDivulgacion, errorGps, reintentarGps } =
    useOrigenActual();

  const listaLugares = useMemo(() => {
    const guardadas: Lugar[] = (
      perfil?.preferencias?.direcciones || []
    )
      .filter(
        (d) => 
          d.coordenadas && coordenadasValidas(d.coordenadas)
      )
      .map((d) => ({
        id: d.id,
        nombre: d.nombre,
        detalle: d.direccion,
        coordenadas: {
          latitude: d.coordenadas!.latitude,
          longitude: d.coordenadas!.longitude,
        },
    }));

    const mostrarLugaresBagua =
      origen.id === ORIGEN_EJEMPLO.id ||
      distanciaKm(origen.coordenadas, CENTRO_BAGUA) <= 35;
    const nombresExistentes = new Set(guardadas.map((g) => g.nombre.toLowerCase()));
    const unicos = (mostrarLugaresBagua ? LUGARES_BAGUA : []).filter(
      (l) => !nombresExistentes.has(l.nombre.toLowerCase())
    );
    return [...guardadas, ...unicos];
  }, [perfil, origen]);

  const textoABuscar = editandoOrigen ? busquedaOrigen : busqueda;
  const esTextoDestinoElegido = !editandoOrigen && destino !== null && destino.nombre === busqueda;
  const busquedaValida = textoABuscar.trim().length >= 2 && !esTextoDestinoElegido;
  const esCoordenada = leerCoordenadas(textoABuscar).tipo !== "texto";
  const latitud = origen.id === ORIGEN_EJEMPLO.id ? undefined : origen.coordenadas.latitude;
  const longitud = origen.id === ORIGEN_EJEMPLO.id ? undefined : origen.coordenadas.longitude;
  const termino = textoABuscar.trim();
  const clave = JSON.stringify([versionCuenta, editandoOrigen, termino, latitud, longitud, intento]);
  const vista = consultaRemota?.clave === clave ? consultaRemota : undefined;
  const lugaresRemotos = vista?.lugares;
  const buscandoRemotoVisible = busquedaValida && !vista && recuperacion === "ausente";

  useEffect(() => {
    if (recuperacion !== "ausente" || !busquedaValida) return;
    const control = new AbortController();
    const punto = latitud !== undefined && longitud !== undefined ? { latitude: latitud, longitude: longitud } : undefined;
    const temporizador = setTimeout(async () => {
      try {
        const lugares = await buscarLugares(termino, punto, control.signal);
        if (!control.signal.aborted) setConsultaRemota({ clave, lugares });
      } catch (error) {
        if (!control.signal.aborted) setConsultaRemota({
          clave, lugares: [], error: error instanceof ErrorBusqueda ? error.message : "No se pudo buscar.",
          reintentar: !(error instanceof ErrorBusqueda && error.tipo === "coordenadas"),
        });
      }
    }, 350);

    return () => {
      control.abort();
      clearTimeout(temporizador);
    };
  }, [clave, termino, latitud, longitud, busquedaValida, recuperacion]);

  // Si ya hay un destino elegido, se muestra la lista completa para poder cambiarlo.
  // Si hay término de búsqueda, combina coincidencias locales con resultados geocodificados.
  const resultados = useMemo(() => {
    const termino = textoABuscar.trim();
    if (!termino || esTextoDestinoElegido) {
      return listaLugares;
    }

    const locales = esCoordenada ? [] : filtrarLugares(termino, listaLugares);
    const nombresLocales = new Set(locales.map((l) => normalizar(l.nombre)));
    const remotos = busquedaValida ? lugaresRemotos ?? [] : [];
    const remotosUnicos = remotos.filter(
      (r) => !nombresLocales.has(normalizar(r.nombre))
    );

    return [...locales, ...remotosUnicos];
  }, [textoABuscar, esTextoDestinoElegido, listaLugares, busquedaValida, lugaresRemotos, esCoordenada]);

  const cambiarBusqueda = (texto: string) => {
    setBusqueda(texto);

    if (destino && texto !== destino.nombre) {
      setDestino(null);
    }
  };

  const limpiarBusqueda = () => {
    setBusqueda("");
    setDestino(null);
  };

  const seleccionarLugar = (lugar: Lugar) => {
    if (editandoOrigen) {
      setOrigen(lugar);
      setEditandoOrigen(false);
      setBusquedaOrigen("");
    } else {
      setDestino(lugar);
      setBusqueda(lugar.nombre);
    }
    
    Keyboard.dismiss();
    expandirPanel();
  };

  const seleccionarPuntoMapa = (coordenadas: PuntoMapa) => {
    if (!coordenadasValidas(coordenadas)) return;
    const seleccionarOrigen = editandoOrigen;
    const borradorVigente = () => {
      const actual = useViajeStore.getState();
      return actual.versionCuenta === versionCuenta && actual.recuperacion === "ausente";
    };

    Keyboard.dismiss();

    const detalleDelPunto = "Dirección sin identificar";

    Alert.alert(
      seleccionarOrigen ? "Seleccionar punto de recojo" : "Seleccionar destino",
      "¿Deseas utilizar el punto seleccionado en el mapa?",
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Confirmar",
          onPress: () => {
            if (!borradorVigente()) return;
            const lugarSeleccionado: Lugar = {
              id: `mapa-${coordenadas.latitude}-${coordenadas.longitude}`,
              nombre: "Punto seleccionado en el mapa",
              detalle: detalleDelPunto,
              coordenadas,
            };

            // Guardar inmediatamente las coordenadas elegidas.
            if (seleccionarOrigen) {
              setOrigen(lugarSeleccionado);
              setEditandoOrigen(false);
              setBusquedaOrigen("");
            } else {
              setDestino(lugarSeleccionado);
              setBusqueda(lugarSeleccionado.nombre);
            }

            // Consultar el nombre de la calle sin bloquear la selección.
            const obtenerNombreDireccion = async () => {
              try {
                const direcciones =
                  await Location.reverseGeocodeAsync(coordenadas).catch((error) => {
                    console.warn("No se pudo resolver la dirección del punto:", error);
                    return [];
                  });

                const direccion = direcciones[0];
                const calle = direccion?.street?.trim();
                const numero = direccion?.streetNumber?.trim();
                const nombreNativo = calle
                  ? `${calle}${numero ? ` ${numero}` : ""}`
                  : direccion?.name?.trim();
                const direccionAlternativa = nombreNativo
                  ? null
                  : await obtenerDireccionInversa(
                      coordenadas.latitude,
                      coordenadas.longitude
                    );
                const nombre =
                  nombreNativo ||
                  direccionAlternativa?.calle ||
                  "Punto seleccionado en el mapa";
                const detalle =
                  direccionAlternativa?.nombreLegible ||
                  [direccion?.city || direccion?.subregion, direccion?.region]
                    .filter(Boolean)
                    .join(", ") ||
                  detalleDelPunto;
                if (!borradorVigente()) return;

                const actualizarLugar = (anterior: Lugar): Lugar =>
                  anterior.id === lugarSeleccionado.id
                    ? { ...anterior, nombre, detalle }
                    : anterior;

                if (seleccionarOrigen) {
                  setOrigen(actualizarLugar);
                } else {
                  setDestino((anterior) =>
                    anterior ? actualizarLugar(anterior) : anterior
                  );

                  if (useViajeStore.getState().destino?.id === lugarSeleccionado.id) {
                    setBusqueda((anterior) => anterior === lugarSeleccionado.nombre ? nombre : anterior);
                  }
                }
              } catch (error) {
                console.warn(
                  "No se pudo obtener la dirección del punto:",
                  error
                );
              }
            };

            void obtenerNombreDireccion();
          },
        },
      ]
    );
  };

  const intercambiarLugares = () => {
    if (!destino) {
      Alert.alert(
        "Selecciona un destino",
        "Primero debes elegir un destino para intercambiar las ubicaciones."
      );
      return;
    }

    if (origen.id === ORIGEN_EJEMPLO.id) {
      Alert.alert(
        "Ubicación pendiente",
        "Espera a que obtengamos tu ubicación GPS antes de intercambiar los lugares."
      );
      return;
    }

    const origenAnterior = origen;
    const destinoAnterior = destino;

    setOrigen(destinoAnterior);
    setDestino(origenAnterior);
    setBusqueda(origenAnterior.nombre);

    Keyboard.dismiss();
  };

  const confirmarDestino = () => {
    router.push("/confirmar-viaje");
  };

  if (recuperacion !== "ausente") return <EstadoRecuperacionViaje />;

  return (
    <GestureHandlerRootView
      style={[
        styles.pantalla,
        { backgroundColor: colores.fondo },
      ]}
    >
      <CabeceraFlujoViaje
        titulo="Seleccionar destino"
        subtitulo="Busca un lugar o selecciónalo en el mapa"
      />

      <View style={styles.zonaMapa}>
        <MapaBase
          centro={origen.coordenadas}
          origen={origen.id === ORIGEN_EJEMPLO.id ? undefined : origen.coordenadas}
          destino={destino?.coordenadas}
          margenInferior={margenMapa}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
          }}
          onSeleccionarPunto={(coordenadas) => {
            void seleccionarPuntoMapa(coordenadas);
          }}
        />

        <PanelSeleccionDestino {...{
          colores, origen, destino, espacioOculto, panelRef, editandoOrigen, busquedaOrigen, busqueda,
          textoABuscar, buscandoRemotoVisible, busquedaValida, vista, errorGps, resultados,
          setMargenMapa, setEspacioOculto, confirmarDestino, expandirPanel, setBusquedaOrigen, setEditandoOrigen,
          intercambiarLugares, cambiarBusqueda, limpiarBusqueda, reintentarGps, recargarFavoritos, seleccionarLugar,
        }}
          errorFavoritos={Boolean(errorFavoritos)}
          reintentarBusqueda={() => setIntento((n) => n + 1)}
        />
      </View>

      <ModalDivulgacionUbicacion
        visible={mostrarDivulgacion}
        onAceptar={aceptarDivulgacion}
        onRechazar={rechazarDivulgacion}
      />
    </GestureHandlerRootView>
  );
}
