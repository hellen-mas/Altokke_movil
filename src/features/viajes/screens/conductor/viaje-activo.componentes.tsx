import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, Text, View } from "react-native";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { useUbicacionConductor } from "@/features/conductores/store/ubicacionConductorStore";
import type { ColoresConductor } from "@/features/conductores/theme/temaConductor";
import { BarraProgresoViaje } from "@/features/viajes/components/BarraProgresoViaje";
import { BotonSosEmergencia } from "@/features/viajes/components/BotonSosEmergencia";
import { IconoMototaxi } from "@/features/viajes/components/IconoMototaxi";
import { MapaBase } from "@/features/viajes/components/MapaBase";
import { CENTRO_BAGUA } from "@/features/viajes/constants/pasajero";
import { usePuntoConLimite } from "@/features/viajes/hooks/use-punto-con-limite";
import { useRutaReal } from "@/features/viajes/hooks/use-ruta-real";
import { metaDeNavegacion, puntoValido, tiempoEsperando, urlNavegacion } from "@/features/viajes/utils/navegacionConductor";
import { formatearSoles } from "@/shared/utils/formato";
import type { crearEstilos } from "./viaje-activo.styles";

type EstilosViaje = ReturnType<typeof crearEstilos>;

export type EstadoIntermedio = "en_camino_origen" | "esperando_pasajero" | "en_viaje";

export const ACCION_POR_ESTADO: Record<
  string,
  { texto: string; icono: keyof typeof Ionicons.glyphMap; siguiente: EstadoIntermedio | "finalizado" }
> = {
  aceptado: { texto: "Voy en camino al pasajero", icono: "navigate", siguiente: "en_camino_origen" },
  en_camino_origen: { texto: "Llegué al punto de encuentro", icono: "location", siguiente: "esperando_pasajero" },
  esperando_pasajero: { texto: "Iniciar viaje", icono: "play", siguiente: "en_viaje" },
  en_viaje: { texto: "Finalizar carrera", icono: "flag", siguiente: "finalizado" },
};

export const ETAPA_POR_ESTADO: Record<string, number> = {
  aceptado: 0,
  en_camino_origen: 1,
  esperando_pasajero: 2,
  en_viaje: 3,
  finalizado: 4,
};

export const ETAPAS_CONDUCTOR = ["Aceptado", "En camino", "Esperando", "En viaje", "Llegó"];

export const TITULO_POR_ESTADO: Record<string, { titulo: string; descripcion: string }> = {
  aceptado: { titulo: "Viaje aceptado", descripcion: "Avisa cuando salgas a recoger al pasajero" },
  en_camino_origen: { titulo: "En camino al pasajero", descripcion: "Dirígete al punto de recogida" },
  esperando_pasajero: { titulo: "Esperando al pasajero", descripcion: "Ya estás en el punto de encuentro" },
  en_viaje: { titulo: "En ruta al destino", descripcion: "Lleva al pasajero a su destino" },
  finalizado: { titulo: "Viaje finalizado", descripcion: "Cobra al pasajero y cierra el viaje" },
};

interface DetallesViajeConductorProps {
  styles: EstilosViaje;
  colores: ColoresConductor;
  nombrePasajero: string | null;
  metodoPago: string;
  origenTexto: string;
  destinoTexto: string;
  tarifaEstimada: number;
  distancia: string;
  onAbrirChat: () => void;
}

export function DetallesViajeConductor({
  styles,
  colores,
  nombrePasajero,
  metodoPago,
  origenTexto,
  destinoTexto,
  tarifaEstimada,
  distancia,
  onAbrirChat,
}: DetallesViajeConductorProps) {
  return (
    <>
      <Text style={styles.seccionTitulo}>Detalles del viaje</Text>
      <View style={styles.detalles}>
        <View style={styles.pasajeroFila}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={20} color={colores.primario} />
          </View>
          <View style={styles.pasajeroInformacion}>
            <Text style={styles.pasajeroNombre}>{nombrePasajero ?? "Pasajero"}</Text>
            <Text style={styles.calificacionTexto}>{metodoPago}</Text>
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.botonChatConductor,
              pressed && { opacity: 0.8 },
            ]}
            onPress={onAbrirChat}
          >
            <Ionicons name="chatbubbles" size={18} color="#FFFFFF" />
            <Text style={styles.botonChatConductorTexto}>Chat</Text>
          </Pressable>
        </View>

        <View style={styles.divisor} />

        <View style={styles.ubicacionFila}>
          <View style={styles.iconoVerde}>
            <Ionicons name="radio-button-on" size={18} color={colores.primario} />
          </View>
          <View style={styles.ubicacionTexto}>
            <Text style={styles.etiqueta}>Recogida</Text>
            <Text style={styles.valorUbicacion}>{origenTexto}</Text>
          </View>
        </View>

        <View style={styles.ubicacionFila}>
          <View style={styles.iconoRojo}>
            <Ionicons name="location" size={18} color={colores.error} />
          </View>
          <View style={styles.ubicacionTexto}>
            <Text style={styles.etiqueta}>Destino</Text>
            <Text style={styles.valorUbicacion}>{destinoTexto}</Text>
          </View>
        </View>

        <View style={styles.divisor} />

        <View style={styles.resumenViaje}>
          <View style={styles.resumenItem}>
            <Ionicons name="cash-outline" size={20} color={colores.primario} />
            <Text style={styles.resumenEtiqueta}>Tarifa</Text>
            <Text style={styles.resumenValor}>{formatearSoles(tarifaEstimada)}</Text>
          </View>
          <View style={styles.separadorVertical} />
          <View style={styles.resumenItem}>
            <Ionicons name="navigate-outline" size={20} color={colores.primario} />
            <Text style={styles.resumenEtiqueta}>Distancia</Text>
            <Text style={styles.resumenValor}>{distancia}</Text>
          </View>
        </View>
      </View>
    </>
  );
}

interface TarjetaCobroViajeProps {
  styles: EstilosViaje;
  colores: ColoresConductor;
  montoCobro: number;
  distancia: string;
  metodoPago: string;
  pagaCon?: number | null;
  vuelto?: number | null;
  confirmando: boolean;
  bloqueado: boolean;
  onConfirmarCobro: () => void;
}

function TarjetaCobroViajeConductor({
  styles,
  colores,
  montoCobro,
  distancia,
  metodoPago,
  pagaCon,
  vuelto,
  confirmando,
  bloqueado,
  onConfirmarCobro,
}: TarjetaCobroViajeProps) {
  return (
    <View style={styles.cobroTarjeta}>
      <View style={styles.cobroIcono}>
        <Ionicons name="cash" size={26} color={colores.primario} />
      </View>
      <Text style={styles.cobroEtiqueta}>Cobra al pasajero</Text>
      <Text style={styles.cobroMonto}>{formatearSoles(montoCobro)}</Text>

      <View style={styles.cobroDesglose}>
        <View style={styles.cobroFila}>
          <Text style={styles.cobroFilaTexto}>Tarifa del viaje</Text>
          <Text style={styles.cobroFilaValor}>{formatearSoles(montoCobro)}</Text>
        </View>
        <View style={styles.cobroFila}>
          <Text style={styles.cobroFilaTexto}>Distancia recorrida</Text>
          <Text style={styles.cobroFilaValor}>{distancia}</Text>
        </View>
        <View style={styles.cobroFila}>
          <Text style={styles.cobroFilaTexto}>Método de pago</Text>
          <Text style={styles.cobroFilaValor}>{metodoPago}</Text>
        </View>
        {pagaCon != null && (
          <View style={styles.cobroFila}>
            <Text style={styles.cobroFilaTexto}>Paga con</Text>
            <Text style={styles.cobroFilaValor}>{formatearSoles(Number(pagaCon))}</Text>
          </View>
        )}
        {vuelto != null && (
          <View style={[styles.cobroFila, styles.cobroFilaDestacada]}>
            <Text style={styles.cobroVueltoTexto}>Vuelto a entregar</Text>
            <Text style={styles.cobroVueltoValor}>{formatearSoles(vuelto)}</Text>
          </View>
        )}
      </View>

      <Pressable
        style={[styles.botonEtapa, styles.cobroBoton, (confirmando || bloqueado) && { opacity: 0.7 }]}
        onPress={onConfirmarCobro}
        disabled={confirmando || bloqueado}
        accessibilityRole="button"
      >
        {confirmando ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />
            <Text style={styles.botonEtapaTexto}>Pago recibido</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

export function VistaCargaViajeConductor({
  styles,
  colores,
}: {
  styles: EstilosViaje;
  colores: ColoresConductor;
}) {
  return (
    <View style={styles.pantalla}>
      <CabeceraConductor titulo="Viaje activo" mostrarAtras compacta />
      <View style={styles.centro}>
        <ActivityIndicator size="large" color={colores.primario} />
        <Text style={styles.centroTexto}>Verificando tu viaje...</Text>
      </View>
    </View>
  );
}

export function VistaErrorViajeConductor({
  styles,
  colores,
  onReintentar,
}: {
  styles: EstilosViaje;
  colores: ColoresConductor;
  onReintentar: () => void;
}) {
  return (
    <View style={styles.pantalla}>
      <CabeceraConductor titulo="Viaje activo" mostrarAtras compacta />
      <View style={styles.centro}>
        <Ionicons name="cloud-offline-outline" size={52} color={colores.textoSec} />
        <Text style={styles.centroTitulo}>No pudimos verificar tu viaje</Text>
        <Text style={styles.centroTexto}>Revisa tu conexión a internet e inténtalo de nuevo.</Text>
        <Pressable style={styles.botonEtapa} onPress={onReintentar} accessibilityRole="button">
          <Text style={styles.botonEtapaTexto}>Reintentar</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function AvisoViajeDesactualizado({
  styles,
  texto = "Sin conexión: estos datos pueden estar desactualizados. Toca para reintentar.",
  onReintentar,
}: {
  styles: EstilosViaje;
  texto?: string;
  onReintentar: () => void;
}) {
  return (
    <Pressable style={styles.avisoDesactualizado} onPress={onReintentar} accessibilityRole="button">
      <Text style={styles.avisoDesactualizadoTexto}>{texto}</Text>
    </Pressable>
  );
}

export function VistaSinViajeConductor({
  styles,
  colores,
}: {
  styles: EstilosViaje;
  colores: ColoresConductor;
}) {
  return (
    <View style={styles.pantalla}>
      <CabeceraConductor titulo="Viaje activo" mostrarAtras compacta />
      <View style={styles.centro}>
        <IconoMototaxi size={52} color={colores.textoSec} />
        <Text style={styles.centroTitulo}>No tienes un viaje activo</Text>
        <Text style={styles.centroTexto}>Acepta una solicitud para empezar un viaje.</Text>
        <Pressable style={styles.botonEtapa} onPress={() => router.replace("/conductor/solicitudes")}>
          <Text style={styles.botonEtapaTexto}>Ver solicitudes</Text>
        </Pressable>
      </View>
    </View>
  );
}

function TiempoEspera({ styles, desde }: { styles: EstilosViaje; desde: string | null }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const intervalo = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(intervalo);
  }, []);
  const tiempo = tiempoEsperando(desde, ahora);
  return <Text style={styles.textoEspera}>{tiempo ? `Esperando ${tiempo}` : "Tiempo de espera sin datos"}</Text>;
}

/** Va fuera del scroll: lo que se necesita en plena carrera no se pierde al desplazar. */
export function BarraCarreraConductor({
  styles,
  estadoViaje,
  viajeId,
  recogida,
  destino,
  esperandoDesde,
}: {
  styles: EstilosViaje;
  estadoViaje: string;
  viajeId: string;
  recogida: { latitude: number; longitude: number } | null;
  destino: { latitude: number; longitude: number } | null;
  esperandoDesde: string | null;
}) {
  const meta = metaDeNavegacion(estadoViaje);

  const navegar = () => {
    const punto = meta === "recogida" ? recogida : destino;
    if (!punto) {
      Alert.alert("Ubicación no disponible", "Este viaje no tiene coordenadas válidas. Usa la dirección escrita.");
      return;
    }
    Linking.openURL(urlNavegacion(punto)).catch(() => {
      Alert.alert("No se pudo abrir el mapa", `Busca estas coordenadas: ${punto.latitude}, ${punto.longitude}`);
    });
  };

  return (
    <View style={styles.barraCarrera}>
      <View style={styles.barraCarreraPrincipal}>
        {meta ? (
          <Pressable style={styles.botonNavegar} onPress={navegar} accessibilityRole="button">
            <Ionicons name="navigate" size={18} color="#FFFFFF" />
            <Text style={styles.botonEtapaTexto}>
              {meta === "recogida" ? "Navegar a la recogida" : "Navegar al destino"}
            </Text>
          </Pressable>
        ) : (
          <TiempoEspera styles={styles} desde={esperandoDesde} />
        )}
      </View>
      <BotonSosEmergencia viajeId={viajeId} />
    </View>
  );
}

export function CabeceraYMapaViajeConductor({
  styles,
  encabezado,
  estadoViaje,
  viajeId,
  origenLat,
  origenLng,
  destinoLat,
  destinoLng,
}: {
  styles: EstilosViaje;
  encabezado: { titulo: string; descripcion: string };
  estadoViaje: string;
  viajeId: string;
  origenLat: number;
  origenLng: number;
  destinoLat: number;
  destinoLng: number;
}) {
  // Se memorizan para que el mapa no vuelva a encuadrar en cada dibujado y respete el zoom manual
  const origen = useMemo(() => puntoValido(origenLat, origenLng), [origenLat, origenLng]);
  const destino = useMemo(() => puntoValido(destinoLat, destinoLng), [destinoLat, destinoLng]);

  const posicion = useUbicacionConductor((estado) => estado.posicion);
  const meta = metaDeNavegacion(estadoViaje);
  // La posición se limita (50 m y 15 s) para no consultar la ruta con cada lectura del GPS
  const ancla = usePuntoConLimite(meta ? posicion : null, `${viajeId}:${estadoViaje}`);
  const { ruta: rutaRestante } = useRutaReal(ancla, meta === "recogida" ? origen : meta === "destino" ? destino : null);
  const { ruta: rutaViaje } = useRutaReal(origen, destino);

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
          origen={origen ?? undefined}
          destino={destino ?? undefined}
          ruta={ancla && rutaRestante.length > 1 ? rutaRestante : rutaViaje}
          ubicacionActual={posicion}
          style={styles.mapa}
        />
      </View>
    </>
  );
}

export function AccionesViajeConductor({
  styles,
  colores,
  accion,
  avanzando,
  confirmandoCobro,
  bloqueado,
  cancelando,
  puedeCancelar,
  estadoViaje,
  montoCobro,
  distancia,
  metodoPago,
  pagaCon,
  vuelto,
  onAvanzarEtapa,
  onConfirmarCobro,
  onAbrirCancelar,
}: {
  styles: EstilosViaje;
  colores: ColoresConductor;
  accion?: { texto: string; icono: keyof typeof Ionicons.glyphMap; siguiente: EstadoIntermedio | "finalizado" };
  avanzando: boolean;
  confirmandoCobro: boolean;
  /** Hay una acción sin verificar: no se permite repetirla */
  bloqueado: boolean;
  cancelando: boolean;
  puedeCancelar: boolean;
  estadoViaje: string | null;
  montoCobro: number;
  distancia: string;
  metodoPago: string;
  pagaCon?: number | null;
  vuelto?: number | null;
  onAvanzarEtapa: () => void;
  onConfirmarCobro: () => void;
  onAbrirCancelar: () => void;
}) {
  return (
    <View style={styles.acciones}>
      {accion && (
        <Pressable
          style={[styles.botonEtapa, (avanzando || bloqueado) && { opacity: 0.7 }]}
          onPress={onAvanzarEtapa}
          disabled={avanzando || bloqueado}
        >
          {avanzando ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name={accion.icono} size={18} color="#FFFFFF" />
              <Text style={styles.botonEtapaTexto}>{accion.texto}</Text>
            </>
          )}
        </Pressable>
      )}

      {estadoViaje === "finalizado" && (
        <TarjetaCobroViajeConductor
          styles={styles}
          colores={colores}
          montoCobro={montoCobro}
          distancia={distancia}
          metodoPago={metodoPago}
          pagaCon={pagaCon}
          vuelto={vuelto}
          confirmando={confirmandoCobro}
          bloqueado={bloqueado}
          onConfirmarCobro={onConfirmarCobro}
        />
      )}

      {estadoViaje === "en_viaje" && (
        <Pressable
          style={styles.botonCancelar}
          accessibilityRole="button"
          onPress={() =>
            router.push(
              { pathname: "/conductor/cuenta/reportar-incidente", params: { origen: "viaje" } },
              { withAnchor: true }
            )
          }
        >
          <Ionicons name="alert-circle-outline" size={19} color={colores.error} />
          <Text style={styles.botonCancelarTexto}>Reportar un incidente</Text>
        </Pressable>
      )}

      {puedeCancelar && (
        <Pressable
          style={[styles.botonCancelar, cancelando && { opacity: 0.5 }]}
          disabled={cancelando || avanzando || bloqueado}
          onPress={onAbrirCancelar}
        >
          <Ionicons name="close-circle-outline" size={19} color={colores.error} />
          <Text style={styles.botonCancelarTexto}>Cancelar viaje</Text>
        </Pressable>
      )}
    </View>
  );
}
