import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { styles } from "../screens/pasajero/mapa.styles";

// Máximo de burbujas que se muestran en el inicio
export const MAX_DESTINOS_FRECUENTES = 3;

export interface DestinoFrecuenteItem {
  id: string;
  nombre: string;
  detalle: string;
  icono: keyof typeof Ionicons.glyphMap;
  coordenadas: { latitude: number; longitude: number } | null;
  esGuardado: boolean;
}

interface ColoresDestinosMapa {
  texto: string;
  secundario: string;
  superficie: string;
  linea: string;
}

interface SeccionDestinosFrecuentesMapaProps {
  colores: ColoresDestinosMapa;
  bloqueandoSolicitud: boolean;
  destinosFrecuentes: DestinoFrecuenteItem[];
  onSeleccionarDestino: (item: DestinoFrecuenteItem) => void;
  onOpcionesDestino: (item: DestinoFrecuenteItem) => void;
}

/**
 * Destinos frecuentes del inicio en burbujas horizontales.
 * Toque = viajar a ese destino; toque largo = editar o quitar;
 * «+» = agregar otro (mientras haya menos del máximo).
 */
export function SeccionDestinosFrecuentesMapa({
  colores,
  bloqueandoSolicitud,
  destinosFrecuentes,
  onSeleccionarDestino,
  onOpcionesDestino,
}: SeccionDestinosFrecuentesMapaProps) {
  const estiloBurbuja = {
    backgroundColor: colores.superficie,
    borderColor: colores.linea,
  };

  return (
    <>
      <View style={styles.encabezadoFrecuentes}>
        <View style={styles.tituloFrecuentes}>
          <Text style={[styles.seccionTitulo, { color: colores.texto }]}>
            Destinos frecuentes
          </Text>
          <Text
            style={[styles.seccionDescripcion, { color: colores.secundario }]}
          >
            Tus lugares habituales
          </Text>
        </View>

        <Pressable
          onPress={() => router.push("/cuenta/direcciones", { withAnchor: true })}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Ver direcciones guardadas"
          style={styles.verTodos}
        >
          <Text style={[styles.verTodosTexto, { color: colores.texto }]}>
            Ver todos
          </Text>
          <Ionicons name="chevron-forward" size={15} color={colores.secundario} />
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.frecuentes}
      >
        {destinosFrecuentes.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => onSeleccionarDestino(item)}
            onLongPress={() => onOpcionesDestino(item)}
            delayLongPress={400}
            disabled={bloqueandoSolicitud}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.frecuente,
              estiloBurbuja,
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons name={item.icono} size={18} color={colores.texto} />
            <Text
              style={[styles.frecuenteNombre, { color: colores.texto }]}
              numberOfLines={1}
            >
              {item.nombre}
            </Text>
          </Pressable>
        ))}

        {destinosFrecuentes.length < MAX_DESTINOS_FRECUENTES && (
          <Pressable
            onPress={() => router.push("/cuenta/direcciones", { withAnchor: true })}
            disabled={bloqueandoSolicitud}
            accessibilityRole="button"
            accessibilityLabel="Añadir destino frecuente"
            style={({ pressed }) => [
              styles.frecuente,
              estiloBurbuja,
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons name="add" size={18} color={colores.texto} />
          </Pressable>
        )}
      </ScrollView>
    </>
  );
}
