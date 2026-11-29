import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { IconoMototaxi } from "@/features/viajes/components/IconoMototaxi";
import type { TipoServicio } from "@/features/viajes/store/viajeStore";
import { styles } from "../screens/pasajero/mapa.styles";

export interface DestinoFrecuenteItem {
  nombre: string;
  detalle: string;
  icono: keyof typeof Ionicons.glyphMap;
  coordenadas: { latitude: number; longitude: number } | null;
  esGuardado: boolean;
}

const SERVICIOS: {
  id: TipoServicio;
  titulo: string;
  descripcion: string;
}[] = [
  {
    id: "normal",
    titulo: "Normal",
    descripcion: "Económico y confiable",
  },
  {
    id: "express",
    titulo: "Express",
    descripcion: "Llegas más rápido",
  },
  {
    id: "reserva",
    titulo: "Reserva",
    descripcion: "Proximamente",
  },
];

interface ColoresServiciosMapa {
  texto: string;
  secundario: string;
  primario: string;
  superficie: string;
  linea: string;
  exitoFondo: string;
  exitoTexto: string;
  campo: string;
}

interface SeccionServiciosYDestinosMapaProps {
  colores: ColoresServiciosMapa;
  tipoServicio: TipoServicio;
  hayViajeActivo: boolean;
  bloqueandoSolicitud: boolean;
  destinosFrecuentes: DestinoFrecuenteItem[];
  onSeleccionarServicio: (servicio: TipoServicio) => void;
  onSeleccionarDestino: (item: DestinoFrecuenteItem) => void;
}

export function SeccionServiciosYDestinosMapa({
  colores,
  tipoServicio,
  hayViajeActivo,
  bloqueandoSolicitud,
  destinosFrecuentes,
  onSeleccionarServicio,
  onSeleccionarDestino,
}: SeccionServiciosYDestinosMapaProps) {
  return (
    <>
      <View style={styles.encabezadoServicios}>
        <Text style={[styles.seccionTitulo, { color: colores.texto }]}>
          Elige cómo viajar
        </Text>
        <Text style={[styles.seccionDescripcion, { color: colores.secundario }]}>
          Selecciona el servicio que prefieras
        </Text>
      </View>

      <View style={styles.servicios}>
        {SERVICIOS.map((servicio) => {
          const seleccionado = servicio.id === tipoServicio;

          return (
            <Pressable
              key={servicio.id}
              onPress={() => onSeleccionarServicio(servicio.id)}
              disabled={hayViajeActivo || bloqueandoSolicitud}
              style={[
                styles.servicio,
                {
                  backgroundColor: seleccionado
                    ? colores.exitoFondo
                    : colores.superficie,
                  borderColor: seleccionado ? colores.primario : colores.linea,
                },
              ]}
            >
              <View style={styles.servicioIcono}>
                {servicio.id === "normal" ? (
                  <IconoMototaxi
                    size={27}
                    color={seleccionado ? colores.exitoTexto : colores.texto}
                  />
                ) : (
                  <Ionicons
                    name={
                      servicio.id === "express"
                        ? "flash-outline"
                        : "calendar-outline"
                    }
                    size={25}
                    color={
                      seleccionado ? colores.exitoTexto : colores.secundario
                    }
                  />
                )}
              </View>

              <Text
                style={[
                  styles.servicioTitulo,
                  { color: seleccionado ? colores.exitoTexto : colores.texto },
                ]}
              >
                {servicio.titulo}
              </Text>
              <Text
                style={[styles.servicioDetalle, { color: colores.secundario }]}
              >
                {servicio.descripcion}
              </Text>

              {servicio.id === "reserva" && (
                <View
                  style={[
                    styles.etiquetaProximamente,
                    { backgroundColor: colores.campo },
                  ]}
                >
                  <Text
                    style={[
                      styles.textoProximamente,
                      { color: colores.secundario },
                    ]}
                  >
                    Pronto
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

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
          onPress={() => router.push("/cuenta/direcciones")}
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

      <View style={styles.frecuentes}>
        {destinosFrecuentes.map((item) => (
          <Pressable
            key={item.nombre}
            onPress={() => onSeleccionarDestino(item)}
            disabled={bloqueandoSolicitud}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.frecuente,
              {
                backgroundColor: colores.superficie,
                borderColor: colores.linea,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View
              style={[styles.frecuenteIcono, { backgroundColor: colores.campo }]}
            >
              <Ionicons name={item.icono} size={21} color={colores.texto} />
            </View>

            <Text
              style={[styles.frecuenteNombre, { color: colores.texto }]}
              numberOfLines={1}
            >
              {item.nombre}
            </Text>

            <Text
              style={[styles.frecuenteDetalle, { color: colores.secundario }]}
              numberOfLines={1}
            >
              {item.esGuardado ? item.detalle : "Configurar"}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}
