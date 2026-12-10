import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import React, { useCallback } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import {
  useTemaConductor,
  type ColoresConductor,
} from "@/features/conductores/theme/temaConductor";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { supabase } from "@/shared/api/supabase";
import { mapearErrorDatabase } from "@/shared/utils/erroresDatabase";
import { conductorService } from "@/features/conductores/services/conductorService";
import { inicioDePeriodos } from "@/features/conductores/utils/resumenGanancias";
import { useQuery } from "@tanstack/react-query";

import { ALTURA_MAXIMA_BARRA, crearEstilos } from "./ganancias.styles";

const ETIQUETAS_DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** Comisiones del mes. null = no se pudieron consultar (no es lo mismo que cero). */
async function consultarComisionMes(conductorId: string, desde: Date): Promise<number | null> {
  let total = 0;
  const pagina = 250;
  for (let inicio = 0; ; inicio += pagina) {
    const { data, error } = await supabase.from("billetera_movimientos")
      .select("monto")
      .eq("conductor_id", conductorId)
      .eq("tipo", "comision_viaje")
      .eq("estado", "completado")
      .gte("creado_en", desde.toISOString())
      .order("id")
      .range(inicio, inicio + pagina - 1);
    if (error) return null;
    for (const movimiento of data) total += Number(movimiento.monto);
    if (data.length < pagina) return total;
  }
}

async function consultarGanancias(conductorId: string) {
  const [resumen, recientes, saldo, comisionMes] = await Promise.all([
    conductorService.obtenerResumenGanancias(conductorId),
    supabase.from("viajes")
      .select("id, origen_texto, destino_texto, tarifa_final, tarifa_estimada, finalizado_en, creado_en")
      .eq("conductor_id", conductorId)
      .eq("estado", "finalizado")
      .order("creado_en", { ascending: false })
      .limit(5),
    supabase.from("conductores_perfil").select("saldo_billetera")
      .eq("usuario_id", conductorId).maybeSingle(),
    consultarComisionMes(conductorId, inicioDePeriodos(new Date()).mes),
  ]);
  if (recientes.error) throw recientes.error;

  const saldoLeido = saldo.error ? null : saldo.data?.saldo_billetera ?? null;
  return {
    resumen,
    comisionMes,
    saldo: saldoLeido === null ? null : Number(saldoLeido),
    ultimosViajes: recientes.data.map((v) => {
      const fecha = new Date(v.finalizado_en ?? v.creado_en);
      return {
        id: v.id,
        origen: v.origen_texto,
        destino: v.destino_texto,
        fecha: fecha.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit" }),
        hora: fecha.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" }),
        monto: Number(v.tarifa_final ?? v.tarifa_estimada ?? 0),
      };
    }),
  };
}

type AparienciaGanancias = { styles: ReturnType<typeof crearEstilos>; c: ColoresConductor };

function GraficoSemanal({ totales, styles, c }: AparienciaGanancias & { totales: readonly number[] }) {
  const porDia = ETIQUETAS_DIAS.map((dia, i) => ({ dia, monto: totales[i] ?? 0 }));

  const montoMaximo = Math.max(
    ...porDia.map((d) => d.monto),
    1
  );

  return (
    <View style={styles.grafico}>
      {porDia.map((dia) => {
        const altura = Math.max(
          6,
          (dia.monto / montoMaximo) * ALTURA_MAXIMA_BARRA
        );

        return (
          <View key={dia.dia} style={styles.columnaBarra}>
            <Text style={styles.montoBarra}>
              {dia.monto > 0 ? dia.monto.toFixed(0) : ""}
            </Text>

            <View
              style={[
                styles.barra,
                {
                  height: altura,
                  backgroundColor:
                    dia.monto > 0 ? c.primario : c.borde,
                },
              ]}
            />

            <Text style={styles.diaEtiqueta}>{dia.dia}</Text>
          </View>
        );
      })}
    </View>
  );
}

function ViajesRecientes({ viajes, styles, c }: AparienciaGanancias & {
  viajes: Awaited<ReturnType<typeof consultarGanancias>>["ultimosViajes"];
}) {
  return (
    <View style={styles.tarjeta}>
      <View style={styles.filaResumen}>
        <Text style={styles.tituloSeccion}>Últimos viajes</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/conductor/cuenta/historial", params: { origen: "ganancias" } }, { withAnchor: true })}>
          <Text style={styles.variacionTexto}>Historial</Text>
        </Pressable>
      </View>

      {viajes.length === 0 ? (
        <View style={styles.vacioContenedor}>
          <Ionicons name="navigate-outline" size={32} color={c.textoSec} />
          <Text style={styles.vacioTexto}>
            Aún no registras carreras completadas.
          </Text>
        </View>
      ) : (
        viajes.map((viaje, index) => (
          <View
            key={viaje.id}
            style={[
              styles.filaViaje,
              index === viajes.length - 1 && styles.sinBorde,
            ]}
          >
            <View style={styles.iconoViaje}>
              <Ionicons name="navigate" size={16} color={c.primario} />
            </View>

            <View style={styles.textosViaje}>
              <Text style={styles.rutaViaje} numberOfLines={1}>
                {viaje.origen} → {viaje.destino}
              </Text>
              <Text style={styles.fechaViaje}>
                {viaje.fecha}, {viaje.hora}
              </Text>
            </View>

            <Text style={styles.montoViaje}>
              S/ {viaje.monto.toFixed(2)}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

export default function GananciasConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const { userId } = useAuth();

  // Si un refresco falla, "data" conserva lo último que se consultó
  const { data, error, refetch } = useQuery({
    queryKey: ["ganancias-conductor", userId],
    queryFn: () => consultarGanancias(userId!),
    enabled: !!userId,
    retry: 1,
    networkMode: "always",
  });

  useFocusEffect(
    useCallback(() => {
      if (userId) void refetch();
    }, [userId, refetch])
  );

  return (
    <View style={styles.container}>
      <CabeceraConductor
        titulo="Ganancias"
        subtitulo="Resumen de actividad"
        mostrarMarca
        mostrarAtras={false}
        compacta
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {!data && !error ? (
          <View style={styles.cargandoContenedor}>
            <ActivityIndicator size="large" color={c.primario} />
            <Text style={styles.cargandoTexto}>Cargando resumen de ganancias...</Text>
          </View>
        ) : !data ? (
          <View style={styles.errorContenedor}>
            <Ionicons name="alert-circle-outline" size={36} color={c.error} />
            <Text style={styles.errorTexto}>
              {mapearErrorDatabase(error, "No se pudieron cargar tus ganancias.")}
            </Text>
            <Pressable style={styles.botonReintentar} onPress={() => void refetch()}>
              <Text style={styles.botonReintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {error && (
              <Pressable accessibilityRole="button" onPress={() => void refetch()}>
                <Text style={styles.errorTexto}>
                  No se pudo actualizar: ves los últimos datos consultados. Toca para reintentar.
                </Text>
              </Pressable>
            )}

            {/* Resumen de la semana */}
            <View style={styles.portada}>
              <Text style={styles.datoEtiqueta}>Ganancias de hoy</Text>
              <Text style={styles.montoGrande}>S/ {data.resumen.totalHoy.toFixed(2)}</Text>
              <Text style={styles.datoEtiqueta}>{data.resumen.viajesCompletadosHoy} viajes completados</Text>
            </View>
            <View style={styles.filaDatos}>
              <View style={styles.dato}><Text style={styles.datoEtiqueta}>Esta semana (bruto)</Text>
                <Text style={styles.datoValor}>S/ {data.resumen.totalSemana.toFixed(2)}</Text></View>
              <View style={styles.dato}><Text style={styles.datoEtiqueta}>Este mes (bruto)</Text>
                <Text style={styles.datoValor}>S/ {data.resumen.totalMes.toFixed(2)}</Text></View>
            </View>
            <Text style={styles.subtituloSeccion}>
              {data.comisionMes === null
                ? "Comisiones del mes no disponibles: no se calcula el neto."
                : `Comisiones del mes · S/ ${data.comisionMes.toFixed(2)} · Neto S/ ${(data.resumen.totalMes - data.comisionMes).toFixed(2)}`}
            </Text>

            {/* Gráfico de barras */}
            <View style={styles.tarjeta}>
              <Text style={styles.tituloSeccion}>Esta semana</Text>
              <Text style={styles.subtituloSeccion}>Por día · Promedio por viaje S/ {data.resumen.promedioPorViaje.toFixed(2)}</Text>

              <GraficoSemanal totales={data.resumen.porDia} styles={styles} c={c} />
            </View>

            {/* Últimos viajes */}
            <ViajesRecientes viajes={data.ultimosViajes} styles={styles} c={c} />

            {/* Saldo de Billetera Digital */}
            <View style={styles.tarjetaBilletera}>
              <Ionicons name="wallet-outline" size={22} color={c.primario} />
              <View style={{ flex: 1 }}>
                <Text style={styles.saldoTitulo}>Saldo operativo en billetera</Text>
                <Text style={styles.saldoTexto}>
                  {data.saldo === null ? "No disponible" : `S/ ${data.saldo.toFixed(2)}`}
                </Text>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
