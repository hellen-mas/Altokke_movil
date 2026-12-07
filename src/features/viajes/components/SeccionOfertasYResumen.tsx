import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { ContraofertaViaje } from "@/features/viajes/services/contraofertaService";
import { formatearSoles, NOMBRE_METODO_PAGO } from "@/features/viajes/utils/viaje";
import { styles } from "../screens/pasajero/buscando-conductor.styles";

interface ColoresTema {
  texto: string;
  secundario: string;
  primario: string;
  superficie: string;
  linea: string;
  exitoTexto: string;
  error: string;
}

interface SeccionOfertasYResumenProps {
  ofertas: ContraofertaViaje[];
  conductorEncontrado: boolean;
  aceptandoOfertaId: string | null;
  accionesBloqueadas: boolean;
  onIgnorarOferta: (ofertaId: string) => void;
  onAceptarOferta: (oferta: ContraofertaViaje) => void;
  origenNombre: string;
  destinoNombre: string;
  servicio: "express" | "normal" | null;
  metodoPago: keyof typeof NOMBRE_METODO_PAGO | null;
  tarifa: number;
  tarifaAcordada: boolean;
  colores: ColoresTema;
}

export function SeccionOfertasYResumen({
  ofertas,
  conductorEncontrado,
  aceptandoOfertaId,
  accionesBloqueadas,
  onIgnorarOferta,
  onAceptarOferta,
  origenNombre,
  destinoNombre,
  servicio,
  metodoPago,
  tarifa,
  tarifaAcordada,
  colores,
}: SeccionOfertasYResumenProps) {
  return (
    <>
      {ofertas.length > 0 && !conductorEncontrado && (
        <View style={styles.seccionOfertas}>
          <Text style={[styles.tituloOfertas, { color: colores.texto }]}>
            Contraofertas recibidas ({ofertas.length})
          </Text>
          {ofertas.map((of) => (
            <View
              key={of.id}
              style={[
                styles.tarjetaOferta,
                {
                  backgroundColor: colores.superficie,
                  borderColor: colores.primario,
                },
              ]}
            >
              <View style={styles.ofertaInfo}>
                <Text style={[styles.ofertaMonto, { color: colores.primario }]}>
                  {formatearSoles(of.tarifa_ofertada)}
                </Text>
                <Text style={[styles.ofertaTiempo, { color: colores.secundario }]}>
                  Llega en ~{of.tiempo_llegada_min} min
                </Text>
              </View>
              <View style={styles.ofertaBotones}>
                <Pressable
                  style={[
                    styles.botonRechazarOferta,
                    { borderColor: colores.linea },
                  ]}
                  onPress={() => onIgnorarOferta(of.id)}
                  disabled={accionesBloqueadas}
                >
                  <Text style={[styles.botonRechazarOfertaTexto, { color: colores.secundario }]}>
                    Ignorar
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.botonAceptarOferta,
                    { backgroundColor: colores.primario },
                    aceptandoOfertaId === of.id && { opacity: 0.7 },
                  ]}
                  onPress={() => onAceptarOferta(of)}
                  disabled={accionesBloqueadas}
                >
                  {aceptandoOfertaId === of.id ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.botonAceptarOfertaTexto}>Aceptar oferta</Text>
                  )}
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}

      <Text style={[styles.seccion, { color: colores.texto }]}>
        Resumen del viaje
      </Text>
      <View
        style={[
          styles.tarjetaResumen,
          {
            backgroundColor: colores.superficie,
            borderColor: colores.linea,
          },
        ]}
      >
        <View style={styles.filaLugar}>
          <Ionicons
            name="radio-button-on"
            size={18}
            color={colores.exitoTexto}
          />
          <Text
            style={[styles.lugarTexto, { color: colores.texto }]}
            numberOfLines={1}
          >
            {origenNombre}
          </Text>
        </View>

        <View style={styles.filaLugar}>
          <Ionicons
            name="location-sharp"
            size={18}
            color={colores.error}
          />
          <Text
            style={[styles.lugarTexto, { color: colores.texto }]}
            numberOfLines={1}
          >
            {destinoNombre}
          </Text>
        </View>

        <View
          style={[styles.separador, { backgroundColor: colores.linea }]}
        />

        <View style={styles.datos}>
          <View style={styles.dato}>
            <Text style={[styles.datoEtiqueta, { color: colores.secundario }]}>
              Servicio
            </Text>
            <Text style={[styles.datoValor, { color: colores.texto }]}>
              {servicio === "express" ? "Express" : servicio === "normal" ? "Normal" : "Sin información"}
            </Text>
          </View>
          <View style={styles.dato}>
            <Text style={[styles.datoEtiqueta, { color: colores.secundario }]}>
              Pago
            </Text>
            <Text style={[styles.datoValor, { color: colores.texto }]}>
              {metodoPago ? NOMBRE_METODO_PAGO[metodoPago] : "Sin información"}
            </Text>
          </View>
          <View style={styles.dato}>
            <Text style={[styles.datoEtiqueta, { color: colores.secundario }]}>
              {tarifaAcordada ? "Tarifa acordada" : "Tarifa estimada"}
            </Text>
            <Text style={[styles.datoValor, { color: colores.texto }]}>
              {formatearSoles(tarifa)}
            </Text>
          </View>
        </View>
      </View>
    </>
  );
}
