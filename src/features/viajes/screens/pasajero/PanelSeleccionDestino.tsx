import type BottomSheet from "@gorhom/bottom-sheet";
import { BottomSheetScrollView, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { Ionicons } from "@expo/vector-icons";
import type { RefObject } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { ALTO_PIE_PANEL, PanelDeslizableViaje } from "@/features/viajes/components/PanelDeslizableViaje";
import type { Lugar } from "@/features/viajes/constants/pasajero";
import { BotonPrincipal } from "@/shared/components/ui/BotonPrincipal";
import type { ColoresTema } from "@/shared/theme/useAltokkeTheme";
import { styles } from "./destino.styles";

type Props = {
  colores: ColoresTema;
  origen: Lugar;
  destino: Lugar | null;
  espacioOculto: number;
  panelRef: RefObject<BottomSheet | null>;
  editandoOrigen: boolean;
  busquedaOrigen: string;
  busqueda: string;
  textoABuscar: string;
  buscandoRemotoVisible: boolean;
  busquedaValida: boolean;
  vista?: { error?: string; reintentar?: boolean };
  errorGps: string | null;
  errorFavoritos: boolean;
  resultados: Lugar[];
  setMargenMapa: (valor: number) => void;
  setEspacioOculto: (valor: number) => void;
  confirmarDestino: () => void;
  expandirPanel: () => void;
  setBusquedaOrigen: (valor: string) => void;
  setEditandoOrigen: (valor: boolean) => void;
  intercambiarLugares: () => void;
  cambiarBusqueda: (valor: string) => void;
  limpiarBusqueda: () => void;
  reintentarGps: () => void;
  recargarFavoritos: () => unknown;
  reintentarBusqueda: () => void;
  seleccionarLugar: (lugar: Lugar) => void;
};

export function PanelSeleccionDestino({
  colores, origen, destino, espacioOculto, panelRef, editandoOrigen, busquedaOrigen, busqueda,
  textoABuscar, buscandoRemotoVisible, busquedaValida, vista, errorGps, errorFavoritos, resultados,
  setMargenMapa, setEspacioOculto, confirmarDestino, expandirPanel, setBusquedaOrigen, setEditandoOrigen,
  intercambiarLugares, cambiarBusqueda, limpiarBusqueda, reintentarGps, recargarFavoritos,
  reintentarBusqueda, seleccionarLugar,
}: Props) {
  return (
    <PanelDeslizableViaje
      alCambiarAlturaPanel={setMargenMapa}
      alCambiarEspacioOculto={setEspacioOculto}
      referencia={panelRef}
      footer={destino && !editandoOrigen ? (
        <View style={[styles.pie, { backgroundColor: colores.superficie, borderTopColor: colores.linea }]}>
          <BotonPrincipal
            titulo="Confirmar destino"
            mostrarIcono
            icono="arrow-forward"
            onPress={confirmarDestino}
          />
        </View>
      ) : undefined}
    >
      <BottomSheetScrollView
        style={styles.listaDeslizable}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.contenidoPanel,
          { paddingBottom: destino && !editandoOrigen ? ALTO_PIE_PANEL + espacioOculto : espacioOculto + 24 },
        ]}
      >
        <View style={styles.ayudaMapa}>
          <Ionicons
            name="finger-print-outline"
            size={15}
            color={colores.secundario}
          />
          <Text style={[styles.ayudaMapaTexto, { color: colores.secundario }]}>
            Mantén presionado el mapa para elegir {editandoOrigen ? "tu punto de recojo" : "un destino"}
          </Text>
        </View>

        {/* Origen */}
          <View
            style={[
              styles.filaOrigen,
              {
                backgroundColor: colores.campo,
                borderColor: colores.linea,
              },
            ]}
          >
            <View
              style={[
                styles.iconoOrigen,
                { backgroundColor: colores.exitoFondo },
              ]}
            >
              <Ionicons
                name="radio-button-on"
                size={20}
                color={colores.exitoTexto}
              />
            </View>

            <View style={styles.textoOrigen}>
              <Text style={[styles.etiqueta, { color: colores.secundario }]}>
                PUNTO DE RECOJO
              </Text>

              {editandoOrigen ? (
                <BottomSheetTextInput
                  value={busquedaOrigen}
                  onFocus={expandirPanel}
                  onChangeText={setBusquedaOrigen}
                  placeholder="Buscar punto de recojo..."
                  placeholderTextColor={colores.secundario}
                  style={[styles.origenNombre, { color: colores.texto }]}
                  autoFocus
                  autoCorrect={false}
                  returnKeyType="search"
                />
              ) : (
                <Pressable
                  onPress={() => {
                    setEditandoOrigen(true);
                    setBusquedaOrigen("");
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Editar origen"
                >
                  <Text
                    style={[styles.origenNombre, { color: colores.texto }]}
                    numberOfLines={1}
                  >
                    {origen.nombre}
                  </Text>
                  <Text
                    style={[styles.etiqueta, { color: colores.secundario }]}
                    numberOfLines={1}
                  >
                    {origen.detalle}
                  </Text>
                </Pressable>
              )}
            </View>
            <Pressable
              onPress={intercambiarLugares}
              accessibilityRole="button"
              accessibilityLabel="Intercambiar origen y destino"
              style={({ pressed }) => [
                styles.botonIntercambio,
                {
                  backgroundColor: pressed
                    ? colores.exitoFondo
                    : colores.superficie,
                },
              ]}
            >
              <Ionicons
                name="swap-vertical"
                size={20}
                color={colores.exitoTexto}
              />
            </Pressable>
          </View>

          {/* Destino */}
          <View
            style={[
              styles.campoDestino,
              {
                backgroundColor: colores.superficie,
                borderColor: colores.primario,
              },
            ]}
          >
            <Ionicons
              name="location-sharp"
              size={20}
              color={colores.exitoTexto}
            />

            <View style={styles.campoDestinoTexto}>
              <Text style={[styles.etiqueta, { color: colores.secundario }]}>
                DESTINO
              </Text>
              <BottomSheetTextInput
                value={busqueda}
                onFocus={expandirPanel}
                onChangeText={(texto) => {
                  if (editandoOrigen) {
                    setEditandoOrigen(false);
                    setBusquedaOrigen("");
                  }

                  cambiarBusqueda(texto);
                }}
                placeholder={"¿A dónde vamos?"}
                placeholderTextColor={colores.secundario}
                style={[styles.input, { color: colores.texto }]}
                autoCorrect={false}
              />
            </View>

            {busqueda.length > 0 && (
              <Pressable onPress={limpiarBusqueda} hitSlop={10}>
                <Ionicons
                  name="close-circle"
                  size={22}
                  color={colores.secundario}
                />
              </Pressable>
            )}
          </View>
          <View style={styles.encabezadoSugerencias}>
            <Text
              style={[
                styles.etiqueta,
                {
                  color: colores.secundario,
                  fontWeight: "800",
                },
              ]}
            >
              {editandoOrigen
                ? "Lugares para recogerme"
                : textoABuscar.trim().length >= 2
                  ? "Resultados de búsqueda"
                  : "Lugares sugeridos"}
            </Text>
            {buscandoRemotoVisible && (
              <ActivityIndicator size="small" color={colores.primario} />
            )}
          </View>

          {/* Sugerencias */}
          <View style={styles.lista}>
            {errorGps && (
              <Text accessibilityRole="button" onPress={reintentarGps} style={{ color: colores.error }}>
                {errorGps} Reintentar
              </Text>
            )}
            {errorFavoritos && (
              <Text accessibilityRole="button" onPress={() => void recargarFavoritos()} style={{ color: colores.error }}>
                No pudimos consultar tus favoritos. Reintentar
              </Text>
            )}
            {busquedaValida && vista?.error && (
              <Text accessibilityRole={vista.reintentar ? "button" : "alert"}
                onPress={vista.reintentar ? reintentarBusqueda : undefined}
                style={{ color: colores.error }}>
                {vista.error}{vista.reintentar ? " Reintentar" : ""}
              </Text>
            )}
            {resultados.length === 0 && !buscandoRemotoVisible && !vista?.error && (
              <Text style={[styles.sinResultados, { color: colores.secundario }]}>
                No encontramos lugares con “{editandoOrigen ? busquedaOrigen : busqueda}”.
              </Text>
            )}

            {resultados.map((lugar) => {
              const elegido = editandoOrigen
                ? lugar.id === origen.id
                : lugar.id === destino?.id;

              return (
                <Pressable
                  key={lugar.id}
                  onPress={() => seleccionarLugar(lugar)}
                  style={({ pressed }) => [
                    styles.lugar,
                    (pressed || elegido) && {
                      backgroundColor: colores.exitoFondo,
                    },
                  ]}
                >
                  <Ionicons
                    name="location-sharp"
                    size={20}
                    color={elegido ? colores.exitoTexto : colores.secundario}
                  />

                  <View style={styles.lugarTextos}>
                    <Text style={[styles.lugarNombre, { color: colores.texto }]}>
                      {lugar.nombre}
                    </Text>
                    <Text
                      style={[
                        styles.lugarDetalle,
                        { color: colores.secundario },
                      ]}
                    >
                      {lugar.detalle}
                    </Text>
                  </View>

                  <Ionicons
                    name={elegido ? "checkmark-circle" : "chevron-forward"}
                    size={elegido ? 22 : 18}
                    color={elegido ? colores.exitoTexto : colores.secundario}
                  />
                </Pressable>
              );
            })}
          </View>
      </BottomSheetScrollView>
    </PanelDeslizableViaje>
  );
}
