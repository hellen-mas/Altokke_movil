import { mapearErrorDatabase } from "@/shared/utils/erroresDatabase";
import { useBilletera } from "../hooks/use-billetera";
import { MovimientoBilletera } from "@/features/finanzas/types/billetera";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { useTemaConductor } from "@/features/conductores/theme/temaConductor";
import { BotonPrincipal } from "@/shared/components/ui/BotonPrincipal";
import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  Platform,
} from "react-native";
import { useCallback, useState } from "react";
import { crearEstilos } from "./billetera.styles";
import RecargaOpenpay from "./recarga-openpay";
import { recargasDisponibles } from "../services/recargaOpenpayService";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";

const formatearMonto = (monto: number) => `S/ ${monto.toFixed(2)}`;

const obtenerTipo = (tipo:MovimientoBilletera["tipo"]) => {
    const tipos = {
        recarga: "Recarga de saldo",
        comision_viaje: "Comisión de viaje",
        retiro: "Retiro de saldo",
        ajuste: "Ajuste de saldo",
    };

    return tipos[tipo];
};

const obtenerEstado = (estado: MovimientoBilletera["estado"]) => {
  const estados = {
    completado: "Completado",
    pendiente: "Pendiente",
    fallido: "Fallido",
  };

  return estados[estado];
};

const obtenerIcono = (
  tipo: MovimientoBilletera["tipo"]
): keyof typeof Ionicons.glyphMap => {
  const iconos = {
    recarga: "add-circle-outline",
    comision_viaje: "car-outline",
    retiro: "arrow-up-circle-outline",
    ajuste: "swap-horizontal-outline",
  } as const;

  return iconos[tipo];
};

const formatearFecha = (fecha: string) =>
  new Date(fecha).toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function BilleteraScreen() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);

  const { origen } = useLocalSearchParams<{
    origen?: string;
  }>();

  const volver = () => {
    if (origen === "cuenta") {
      router.replace("/conductor/cuenta");
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace("/conductor/cuenta");
  };

  const [mostrarRecarga, setMostrarRecarga] = useState(false);

  const {
    saldo,
    movimientos,
    cargando,
    actualizando,
    error,
    hayDatos,
    refrescar,
  } = useBilletera();

  // Al volver a la pantalla se consulta de nuevo (tras un viaje o una recarga)
  useFocusEffect(useCallback(() => { void refrescar(); }, [refrescar]));

  const solicitarRecarga = () => {
    setMostrarRecarga(true);
  };

  return (
    <View style={styles.container}>
      {Platform.OS === "android" && (
        <RecargaOpenpay
          visible={mostrarRecarga}
          onCerrar={() => setMostrarRecarga(false)}
          onRecargaProcesada={async () => {
            const { error } = await refrescar();
            if (error) throw error;
          }}
        />
      )}
      
      <CabeceraConductor
        titulo="Mi billetera"
        mostrarAtras
        compacta
        onAtras={volver}
      />

      <ScrollView
        contentContainerStyle={styles.contenido}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={actualizando}
            onRefresh={() => void refrescar()}
            tintColor={c.primario}
          />
        }
      >
        <View style={styles.tarjetaSaldo}>
          <View style={styles.filaSuperior}>
            <Text style={styles.etiquetaSaldo}>
              SALDO DISPONIBLE
            </Text>

            <View style={styles.badgePruebas}>
              <Text style={styles.textoBadge}>
                MODO PRUEBAS
              </Text>
            </View>
          </View>

          <Text style={styles.montoSaldo}>
            {saldo === null ? "No disponible" : formatearMonto(saldo)}
          </Text>

          {recargasDisponibles ? (
            <BotonPrincipal
              titulo="Recargar saldo"
              onPress={solicitarRecarga}
              mostrarIcono
              icono="add-circle-outline"
              estilo={styles.botonRecarga}
            />
          ) : (
            <View style={styles.avisoRecarga}>
              <Ionicons
                name="information-circle-outline"
                size={21}
                color="#FFFFFF"
              />
              <Text style={styles.textoAvisoRecarga}>
                {Platform.OS === "ios"
                  ? "Las recargas todavía no están disponibles en iOS. Por ahora puedes realizarlas desde un dispositivo Android."
                  : "Las recargas no están habilitadas en esta versión de la app."}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.encabezadoHistorial}>
          <Text style={styles.tituloHistorial}>
            Historial de movimientos
          </Text>

          <Text style={styles.subtituloHistorial}>
            Últimos 30 movimientos
          </Text>
        </View>

        {error && hayDatos && (
          <Pressable onPress={() => void refrescar()}>
            <Text style={styles.textoSecundario}>
              No se pudo actualizar: ves los últimos datos consultados. Toca para reintentar.
            </Text>
          </Pressable>
        )}

        {cargando ? (
          <View style={styles.estado}>
            <ActivityIndicator size="large" color={c.primario} />
            <Text style={styles.textoSecundario}>
              Consultando tu billetera...
            </Text>
          </View>
        ) : error && !hayDatos ? (
          <View style={styles.estado}>
            <Ionicons
              name="alert-circle-outline"
              size={38}
              color={c.error}
            />

            <Text style={styles.textoSecundario}>
              {mapearErrorDatabase(error, "No se pudo consultar la billetera.")}
            </Text>

            <Pressable onPress={() => void refrescar()}>
              <Text style={styles.textoReintentar}>
                Intentar nuevamente
              </Text>
            </Pressable>
          </View>
        ) : movimientos.length === 0 ? (
          <View style={styles.estado}>
            <Ionicons
              name="wallet-outline"
              size={42}
              color={c.textoSec}
            />

            <Text style={styles.textoVacio}>
              Todavía no tienes movimientos.
            </Text>

            <Text style={styles.textoSecundario}>
              Cuando realices una recarga u otra operación,
              aparecerá aquí.
            </Text>
          </View>
        ) : (
          movimientos.map((movimiento) => {
            const esDebito =
              movimiento.tipo === "comision_viaje" ||
              movimiento.tipo === "retiro";

            const monto = Number(movimiento.monto);
            const signo = esDebito || monto < 0 ? "−" : movimiento.tipo === "recarga" ? "+" : "";

            // Solo un movimiento completado se ve como éxito
            const colorEstado =
              movimiento.estado === "fallido" ? c.error : movimiento.estado === "pendiente" ? c.ambar : c.primario;
            const colorMonto = movimiento.estado === "completado" && esDebito ? c.texto : colorEstado;

            return (
              <View
                key={movimiento.id}
                style={styles.tarjetaMovimiento}
              >
                <View style={styles.iconoMovimiento}>
                  <Ionicons
                    name={obtenerIcono(movimiento.tipo)}
                    size={23}
                    color={c.primario}
                  />
                </View>

                <View style={styles.detalleMovimiento}>
                  <Text style={styles.nombreMovimiento}>
                    {obtenerTipo(movimiento.tipo)}
                  </Text>

                  <Text style={styles.descripcionMovimiento}>
                    {movimiento.descripcion || "Operación de billetera"}
                  </Text>

                  <Text style={styles.fechaMovimiento}>
                    {formatearFecha(movimiento.creado_en)}
                  </Text>

                  <Text style={[styles.estadoMovimiento, { color: colorEstado }]}>
                    {obtenerEstado(movimiento.estado)}
                  </Text>
                </View>

                <Text
                  style={[
                    styles.montoMovimiento,
                    { color: colorMonto },
                  ]}
                >
                  {signo}{formatearMonto(Math.abs(monto))}
                </Text>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}
