import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useMemo, useState } from "react";
import { BackHandler, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { TabActions } from "@react-navigation/native";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { FlashList } from "@shopify/flash-list";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { useUserId } from "@/features/autenticacion/hooks/useAuth";
import { mapearErrorDatabase } from "@/shared/utils/erroresDatabase";
import { useQuery } from "@tanstack/react-query";
import { conductorService } from "@/features/conductores/services/conductorService";
import type { EstadoViaje } from "@/features/conductores/types/conductor";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import { formatearSoles } from "@/shared/utils/formato";

export type ViajeReal = {
  id: string;
  fecha: string;
  hora: string;
  origen: string;
  destino: string;
  monto: number;
  estado: EstadoViaje;
};

type Filtro = "todos" | EstadoViaje;

const FILTROS: { id: Filtro; titulo: string }[] = [
  { id: "todos", titulo: "Todos" },
  { id: "Completado", titulo: "Completados" },
  { id: "Cancelado", titulo: "Cancelados" },
];

const Separador = () => <View style={styles.separadorItem} />;

const TarjetaHistorialConductor = React.memo(function TarjetaHistorialConductor({
  viaje,
}: {
  viaje: ViajeReal;
}) {
  const { colores } = useAltokkeTheme();
  const completado = viaje.estado === "Completado";

  return (
    <View
      style={[
        styles.tarjeta,
        {
          borderBottomColor: colores.linea,
        },
      ]}
    >
      <View style={styles.filaHeader}>
        <View>
          <Text style={[styles.monto, { color: colores.texto }]}>{formatearSoles(viaje.monto)}</Text>
          <Text style={[styles.fecha, { color: colores.secundario }]}>{viaje.fecha}, {viaje.hora}</Text>
        </View>
        <View
          style={[
            styles.badge,
            {
              backgroundColor: completado
                ? `${colores.exitoTexto}20`
                : `${colores.error}20`,
            },
          ]}
        >
          <Ionicons
            name={completado ? "checkmark-circle" : "close-circle"}
            size={13}
            color={completado ? colores.exitoTexto : colores.error}
          />
          <Text
            style={[
              styles.badgeText,
              {
                color: completado ? colores.exitoTexto : colores.error,
              },
            ]}
          >
            {viaje.estado}
          </Text>
        </View>
      </View>

      <View style={styles.rutaBox}>
        <View
          style={[
            styles.puntoOrigen,
            { backgroundColor: colores.exitoTexto },
          ]}
        />
        <Text
          style={[styles.rutaTexto, { color: colores.texto }]}
          numberOfLines={1}
        >
          {viaje.origen}
        </Text>
      </View>
      <View
        style={[styles.rutaLinea, { backgroundColor: colores.linea }]}
      />
      <View style={styles.rutaBox}>
        <View
          style={[
            styles.puntoDestino,
            { backgroundColor: colores.primario },
          ]}
        />
        <Text
          style={[styles.rutaTexto, { color: colores.texto }]}
          numberOfLines={1}
        >
          {viaje.destino}
        </Text>
      </View>


    </View>
  );
});

export default function HistorialConductor() {
  const { colores } = useAltokkeTheme();
  const userId = useUserId();
  const [filtro, setFiltro] = useState<Filtro>("todos");

  // La lista y el total semanal se consultan por separado: si uno falla, el otro se muestra
  const lista = useQuery({
    queryKey: ["historial-conductor", userId],
    queryFn: () => conductorService.obtenerHistorialConductor(userId!),
    enabled: !!userId,
    retry: 1,
    networkMode: "always",
  });
  const resumen = useQuery({
    queryKey: ["resumen-semana-conductor", userId],
    queryFn: () => conductorService.obtenerResumenGanancias(userId!),
    enabled: !!userId,
    retry: 1,
    networkMode: "always",
  });

  const { refetch: recargarLista } = lista;
  const { refetch: recargarResumen } = resumen;
  const cargarHistorial = useCallback(() => {
    void recargarLista();
    void recargarResumen();
  }, [recargarLista, recargarResumen]);

  const viajes = lista.data;

  // Si se abrió desde Ganancias, "Volver" regresa allí y no al menú de Cuenta
  const { origen } = useLocalSearchParams<{ origen?: string }>();
  const navigation = useNavigation();
  const volverAGanancias = useCallback(() => {
    const tabs = navigation.getParent();
    if (origen !== "ganancias" || !tabs) return false;
    tabs.dispatch(TabActions.jumpTo("ganancias"));
    return true;
  }, [navigation, origen]);

  useFocusEffect(useCallback(() => {
    const suscripcion = BackHandler.addEventListener("hardwareBackPress", volverAGanancias);
    return () => suscripcion.remove();
  }, [volverAGanancias]));

  const filtrados = useMemo(() => {
    return (viajes ?? []).filter((v) => filtro === "todos" || v.estado === filtro);
  }, [viajes, filtro]);

  const renderItem = useCallback(
    ({ item }: { item: ViajeReal }) => (
      <TarjetaHistorialConductor viaje={item} />
    ),
    []
  );

  const keyExtractor = useCallback((item: ViajeReal) => item.id, []);

  const renderEmpty = useMemo(
    () => (
      <View style={styles.vacio}>
        <Ionicons
          name="car-outline"
          size={48}
          color={colores.secundario}
        />
        <Text style={[styles.vacioTexto, { color: colores.secundario }]}>
          {viajes
            ? "No hay viajes registrados en esta sección."
            : lista.error
              ? `${mapearErrorDatabase(lista.error, "No se pudo consultar el historial.")} Desliza hacia abajo para reintentar.`
              : "Cargando historial…"}
        </Text>
      </View>
    ),
    [colores.secundario, viajes, lista.error]
  );

  return (
    <View style={[styles.container, { backgroundColor: colores.fondo }]}>
      <CabeceraConductor
        titulo="Historial"
        mostrarAtras
        compacta
        onAtras={() => { if (!volverAGanancias()) router.back(); }}
      />

      <View
        style={[
          styles.resumen,
          {
            backgroundColor: colores.superficie,
            borderColor: colores.linea,
          },
        ]}
      >
        <View style={styles.resumenDato}>
          <Text style={[styles.resumenValor, { color: colores.texto }]}>
            {viajes?.length ?? "—"}
          </Text>
          <Text
            style={[styles.resumenEtiqueta, { color: colores.secundario }]}
          >
            Viajes recientes
          </Text>
        </View>
        <View
          style={[styles.separador, { backgroundColor: colores.linea }]}
        />
        <View style={styles.resumenDato}>
          <Text
            style={[styles.resumenValor, { color: colores.exitoTexto }]}
          >
            {resumen.data ? formatearSoles(resumen.data.totalSemana) : "—"}
          </Text>
          <Text
            style={[styles.resumenEtiqueta, { color: colores.secundario }]}
          >
            Ganado esta semana
          </Text>
        </View>
      </View>

      {viajes && (lista.error || resumen.error) && (
        <Text style={[styles.avisoError, { color: colores.error }]}>
          No se pudo actualizar todo. Desliza hacia abajo para reintentar.
        </Text>
      )}

      <View style={styles.filtros}>
        {FILTROS.map((op) => {
          const activo = op.id === filtro;
          return (
            <Pressable
              key={op.id}
              style={[
                styles.filtro,
                {
                  backgroundColor: activo
                    ? colores.primario
                    : colores.superficie,
                  borderColor: activo
                    ? colores.primario
                    : colores.linea,
                },
              ]}
              onPress={() => setFiltro(op.id)}
            >
              <Text
                style={[
                  styles.filtroTexto,
                  {
                    color: activo
                      ? colores.textoBoton
                      : colores.secundario,
                  },
                ]}
              >
                {op.titulo}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.listaContenedor}>
        <FlashList
          data={filtrados}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          ItemSeparatorComponent={Separador}
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={lista.isFetching && Boolean(viajes)}
              onRefresh={cargarHistorial}
              tintColor={colores.primario}
              colors={[colores.primario]}
            />
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  resumen: {
    flexDirection: "row",
    marginHorizontal: 18,
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  resumenDato: {
    flex: 1,
    alignItems: "center",
  },
  resumenValor: {
    fontSize: 20,
    fontWeight: "800",
  },
  resumenEtiqueta: {
    fontSize: 13,
    marginTop: 2,
  },
  separador: {
    width: 1,
  },
  avisoError: {
    fontSize: 13,
    paddingHorizontal: 18,
    marginTop: 8,
  },
  filtros: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 18,
    marginTop: 12,
    marginBottom: 8,
  },
  filtro: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  filtroTexto: {
    fontSize: 13,
    fontWeight: "600",
  },
  listaContenedor: {
    flex: 1,
  },
  scroll: {
    padding: 18,
    paddingBottom: 40,
  },
  separadorItem: {
    height: 12,
  },
  vacio: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    gap: 12,
  },
  vacioTexto: {
    fontSize: 15,
  },
  tarjeta: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  filaHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  fecha: {
    fontSize: 13,
    fontWeight: "500",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  rutaBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  puntoOrigen: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  puntoDestino: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rutaLinea: {
    width: 2,
    height: 12,
    marginLeft: 3,
  },
  rutaTexto: {
    fontSize: 14,
    flex: 1,
  },
  monto: {
    fontSize: 18,
    fontWeight: "800",
  },
});
