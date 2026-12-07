import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { styles } from "../screens/pasajero/mapa.styles";

interface ColoresMapaRuta {
  superficie: string;
  exitoTexto: string;
  exitoFondo: string;
  secundario: string;
  texto: string;
  linea: string;
  error: string;
  campo: string;
}

interface TarjetaRutaYEstadoMapaProps {
  colores: ColoresMapaRuta;
  direccionOrigen: string;
  destinoNombre?: string | null;
  hayDestino: boolean;
  hayViajeActivo: boolean;
  bloqueandoSolicitud: boolean;
  errorUbicacion: string | null;
  origenConfirmado: boolean;
  verificandoViajeActivo: boolean;
  viajeActivoId: string | null;
  abriendoViaje: boolean;
  onIrADestino: () => void;
  onEditarRecojo: () => void;
  onLimpiarDestino: () => void;
  onContinuarViaje: () => void;
}

export function TarjetaRutaYEstadoMapa({
  colores,
  direccionOrigen,
  destinoNombre,
  hayDestino,
  hayViajeActivo,
  bloqueandoSolicitud,
  errorUbicacion,
  origenConfirmado,
  verificandoViajeActivo,
  viajeActivoId,
  abriendoViaje,
  onIrADestino,
  onEditarRecojo,
  onLimpiarDestino,
  onContinuarViaje,
}: TarjetaRutaYEstadoMapaProps) {
  return (
    <>
      <View style={[styles.tarjetaRuta, { backgroundColor: colores.superficie }]}>
        <View style={styles.filaOrigen}>
          <View style={styles.indicadorOrigen}>
            <View
              style={[
                styles.puntoOrigen,
                { backgroundColor: colores.exitoTexto },
              ]}
            />
          </View>

          <View style={styles.textoOrigen}>
            <Text style={[styles.etiquetaUbicacion, { color: colores.secundario }]}>
              PUNTO DE RECOJO
            </Text>

            <Text
              style={[styles.origenDetalle, { color: colores.texto }]}
              numberOfLines={2}
            >
              {direccionOrigen}
            </Text>
          </View>

          <Pressable
            onPress={onEditarRecojo}
            disabled={bloqueandoSolicitud}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Cambiar punto de recojo"
            style={styles.botonEditar}
          >
            <Ionicons name="create-outline" size={20} color={colores.secundario} />
          </Pressable>
        </View>

        <View style={[styles.divisorRuta, { backgroundColor: colores.linea }]} />

        <Pressable
          onPress={onIrADestino}
          disabled={bloqueandoSolicitud}
          accessibilityRole="button"
          accessibilityLabel="Seleccionar destino"
          style={({ pressed }) => [
            styles.filaDestino,
            pressed && { opacity: 0.65 },
          ]}
        >
          <View style={styles.indicadorDestino}>
            <Ionicons name="location-sharp" size={20} color={colores.error} />
          </View>

          <Text
            style={[
              styles.destinoTexto,
              { color: hayDestino ? colores.texto : colores.secundario },
            ]}
            numberOfLines={1}
          >
            {destinoNombre || "¿A dónde vamos?"}
          </Text>

          {hayDestino && !hayViajeActivo ? (
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                onLimpiarDestino();
              }}
              disabled={bloqueandoSolicitud}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Quitar destino"
            >
              <Ionicons name="close-circle" size={21} color={colores.secundario} />
            </Pressable>
          ) : (
            <Ionicons name="chevron-forward" size={19} color={colores.secundario} />
          )}
        </Pressable>
      </View>

      {errorUbicacion && !origenConfirmado && (
        <View style={styles.avisoUbicacion}>
          <Ionicons name="information-circle-outline" size={17} color={colores.secundario} />
          <Text style={[styles.avisoTexto, { color: colores.secundario }]}>
            {errorUbicacion}
          </Text>
        </View>
      )}

      {verificandoViajeActivo ? (
        <View style={[styles.viajeActivo, { backgroundColor: colores.campo }]}>
          <ActivityIndicator size="small" color={colores.exitoTexto} />
          <Text style={{ color: colores.secundario }}>
            Verificando tus viajes activos...
          </Text>
        </View>
      ) : viajeActivoId ? (
        <Pressable
          onPress={onContinuarViaje}
          disabled={abriendoViaje}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.viajeActivo,
            { backgroundColor: colores.exitoFondo },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Ionicons name="car-sport-outline" size={28} color={colores.exitoTexto} />

          <View style={styles.viajeActivoTextos}>
            <Text style={[styles.viajeActivoTitulo, { color: colores.texto }]}>
              Tienes un viaje en curso
            </Text>

            <Text style={[styles.textoPequeno, { color: colores.secundario }]}>
              {abriendoViaje ? "Recuperando tu viaje..." : "Toca para continuar"}
            </Text>
          </View>

          {abriendoViaje ? (
            <ActivityIndicator color={colores.exitoTexto} />
          ) : (
            <Ionicons name="arrow-forward" size={20} color={colores.exitoTexto} />
          )}
        </Pressable>
      ) : null}
    </>
  );
}
