import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { BarraProgresoViaje } from "@/features/viajes/components/BarraProgresoViaje";
import { BotonSosEmergencia } from "@/features/viajes/components/BotonSosEmergencia";
import { useUbicacionConductor } from "@/features/conductores/store/ubicacionConductorStore";
import { AvisoMapaViaje } from "@/features/viajes/components/AvisoMapaViaje";
import { usePuntoConLimite } from "@/features/viajes/hooks/use-punto-con-limite";
import { useRutaReal } from "@/features/viajes/hooks/use-ruta-real";
import { MapaBase } from "@/features/viajes/components/MapaBase";
import { CENTRO_BAGUA } from "@/features/viajes/constants/pasajero";
import type { crearEstilos } from "./viaje-activo.styles";

type EstilosViaje = ReturnType<typeof crearEstilos>;

const ETAPA_POR_ESTADO: Record<string, number> = {
  aceptado: 0,
  en_camino_origen: 1,
  esperando_pasajero: 2,
  en_viaje: 3,
  finalizado: 4,
};

const ETAPAS_CONDUCTOR = ["Aceptado", "En camino", "Esperando", "En viaje", "Llegó"];

export function CabeceraYMapaViajeConductor({
  styles,
  encabezado,
  estadoViaje,
  viajeId,
  origen,
  destino,
}: {
  styles: EstilosViaje;
  encabezado: { titulo: string; descripcion: string };
  estadoViaje: string;
  viajeId: string;
  origen: { latitude: number; longitude: number };
  destino: { latitude: number; longitude: number };
}) {
  const posicion = useUbicacionConductor((estado) => estado.posicion);
  const enCurso = estadoViaje !== "finalizado";
  const ancla = usePuntoConLimite(enCurso ? posicion : null, viajeId);
  const objetivo = estadoViaje === "en_viaje" ? destino : origen;
  const seguimiento = useRutaReal(ancla, enCurso ? objetivo : null);

  return (
    <>
      <View style={styles.estadoRuta}>
        <View style={styles.estadoIcono}>
          <Ionicons name="navigate" size={20} color="#FFFFFF" />
        </View>
        <View style={styles.estadoInformacion}>
          <Text style={styles.estadoTitulo}>{encabezado.titulo}</Text>
          <Text style={styles.estadoDescripcion}>{encabezado.descripcion}</Text>
        </View>
      </View>

      <BarraProgresoViaje
        etapaActual={ETAPA_POR_ESTADO[estadoViaje] ?? 0}
        etapas={ETAPAS_CONDUCTOR}
      />

      <View style={styles.mapaContainer}>
        <MapaBase
          centro={CENTRO_BAGUA}
          origen={origen}
          destino={destino}
          conductores={enCurso && posicion ? [posicion] : []}
          ruta={seguimiento.ruta}
          style={styles.mapa}
        />
        <AvisoMapaViaje
          aproximada={seguimiento.esRespaldo}
          calculando={seguimiento.cargando}
          avisoUbicacion={enCurso && !posicion ? "Esperando la ubicación del conductor…" : undefined}
        />
        <View style={styles.sosSuperpuesto}>
          <BotonSosEmergencia
            viajeId={viajeId}
          />
        </View>
      </View>
    </>
  );
}
