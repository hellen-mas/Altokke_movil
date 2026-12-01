import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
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

const ALTURA_MAXIMA_BARRA = 90;

const ETIQUETAS_DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

interface ViajeResumen {
  id: string;
  origen: string;
  destino: string;
  fecha: string;
  hora: string;
  monto: number;
}

interface DiaGanancia {
  dia: string;
  monto: number;
}

export default function GananciasConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const { userId } = useAuth();

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalMes, setTotalMes] = useState(0);
  const [comisionMes, setComisionMes] = useState<number | null>(null);
  const [totalSemana, setTotalSemana] = useState(0);
  const [totalHoy, setTotalHoy] = useState(0);
  const [viajesCompletadosHoy, setViajesCompletadosHoy] = useState(0);
  const [promedioPorViaje, setPromedioPorViaje] = useState(0);
  const [porDia, setPorDia] = useState<DiaGanancia[]>(
    ETIQUETAS_DIAS.map((dia) => ({ dia, monto: 0 }))
  );
  const [ultimosViajes, setUltimosViajes] = useState<ViajeResumen[]>([]);
  const [saldoBilletera, setSaldoBilletera] = useState(0);

  const cargarDatosFinancieros = useCallback(async () => {
    if (!userId) {
      setCargando(false);
      return;
    }

    try {
      setCargando(true);
      setError(null);

      const ahora = new Date();
      const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
      const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
      const inicioSemana = new Date(inicioHoy);
      inicioSemana.setDate(inicioHoy.getDate() - (ahora.getDay() + 6) % 7);
      const inicio = new Date(Math.min(inicioMes.getTime(), inicioSemana.getTime()));

      const consulta = () => supabase.from("viajes")
        .select("id, origen_texto, destino_texto, tarifa_final, tarifa_estimada, creado_en")
        .eq("conductor_id", userId)
        .eq("estado", "finalizado")
        .order("creado_en", { ascending: false })
        .order("id", { ascending: false });

      const [recientes, saldo] = await Promise.all([
        consulta().limit(5),
        supabase.from("conductores_perfil").select("saldo_billetera")
          .eq("usuario_id", userId).maybeSingle(),
      ]);
      if (recientes.error) throw recientes.error;
      setSaldoBilletera(Number(saldo.data?.saldo_billetera ?? 0));

      const lista = [];
      const pagina = 250;
      for (let desde = 0; ; desde += pagina) {
        const { data, error: errorViajes } = await consulta()
          .gte("creado_en", inicio.toISOString())
          .lte("creado_en", ahora.toISOString())
          .range(desde, desde + pagina - 1);
        if (errorViajes) throw errorViajes;
        lista.push(...data);
        if (data.length < pagina) break;
      }

      let sumaMes = 0;
      let comision = 0;
      let comisionDisponible = true;
      for (let desde = 0; ; desde += pagina) {
        const { data, error } = await supabase.from("billetera_movimientos")
          .select("monto")
          .eq("conductor_id", userId)
          .eq("tipo", "comision_viaje")
          .eq("estado", "completado")
          .gte("creado_en", inicioMes.toISOString())
          .lte("creado_en", ahora.toISOString())
          .order("id")
          .range(desde, desde + pagina - 1);
        if (error) {
          comisionDisponible = false;
          break;
        }
        for (const movimiento of data) comision += Number(movimiento.monto);
        if (data.length < pagina) break;
      }
      let sumaSemana = 0;
      let sumaHoy = 0;
      let conteoHoy = 0;
      let conteoSemana = 0;

      const montosPorDia: number[] = [0, 0, 0, 0, 0, 0, 0];

      const formateados: ViajeResumen[] = (recientes.data ?? []).map((v) => {
        const fecha = new Date(v.creado_en);
        return {
          id: v.id,
          origen: v.origen_texto,
          destino: v.destino_texto,
          fecha: fecha.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit" }),
          hora: fecha.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" }),
          monto: Number(v.tarifa_final ?? v.tarifa_estimada ?? 0),
        };
      });

      for (const v of lista) {
        const fechaViaje = new Date(v.creado_en);
        const monto = Number(v.tarifa_final ?? v.tarifa_estimada ?? 0);
        if (fechaViaje >= inicioMes) {
          sumaMes += monto;
        }

        if (fechaViaje >= inicioSemana) {
          sumaSemana += monto;
          conteoSemana += 1;

          const diaIndice = (fechaViaje.getDay() + 6) % 7;
          montosPorDia[diaIndice] += monto;
        }

        if (fechaViaje >= inicioHoy) {
          sumaHoy += monto;
          conteoHoy += 1;
        }
      }

      setTotalMes(sumaMes);
      setComisionMes(comisionDisponible ? comision : null);
      setTotalSemana(sumaSemana);
      setTotalHoy(sumaHoy);
      setViajesCompletadosHoy(conteoHoy);
      setPromedioPorViaje(conteoSemana > 0 ? sumaSemana / conteoSemana : 0);
      setPorDia(
        ETIQUETAS_DIAS.map((dia, idx) => ({
          dia,
          monto: montosPorDia[idx],
        }))
      );
      setUltimosViajes(formateados);
    } catch (err: unknown) {
      console.warn("Aviso al cargar ganancias del conductor:", err);
      setError(mapearErrorDatabase(err, "No se pudieron cargar los datos de ganancias. Verifica tu conexión."));
    } finally {
      setCargando(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      cargarDatosFinancieros();
    }, [cargarDatosFinancieros])
  );

  const montoMaximo = Math.max(
    ...porDia.map((d) => d.monto),
    1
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
        {cargando ? (
          <View style={styles.cargandoContenedor}>
            <ActivityIndicator size="large" color={c.primario} />
            <Text style={styles.cargandoTexto}>Cargando resumen de ganancias...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorContenedor}>
            <Ionicons name="alert-circle-outline" size={36} color={c.error} />
            <Text style={styles.errorTexto}>{error}</Text>
            <Pressable style={styles.botonReintentar} onPress={cargarDatosFinancieros}>
              <Text style={styles.botonReintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* Resumen de la semana */}
            <View style={styles.portada}>
              <Text style={styles.datoEtiqueta}>Ganancias de hoy</Text>
              <Text style={styles.montoGrande}>S/ {totalHoy.toFixed(2)}</Text>
              <Text style={styles.datoEtiqueta}>{viajesCompletadosHoy} viajes completados</Text>
            </View>
            <View style={styles.filaDatos}>
              <View style={styles.dato}><Text style={styles.datoEtiqueta}>Esta semana</Text>
                <Text style={styles.datoValor}>S/ {totalSemana.toFixed(2)}</Text></View>
              <View style={styles.dato}><Text style={styles.datoEtiqueta}>Este mes</Text>
                <Text style={styles.datoValor}>S/ {totalMes.toFixed(2)}</Text></View>
            </View>
            {comisionMes !== null && <Text style={styles.subtituloSeccion}>Comisiones del mes · S/ {comisionMes.toFixed(2)}</Text>}

            {/* Gráfico de barras */}
            <View style={styles.tarjeta}>
              <Text style={styles.tituloSeccion}>Esta semana</Text>
              <Text style={styles.subtituloSeccion}>Por día · Promedio por viaje S/ {promedioPorViaje.toFixed(2)}</Text>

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
            </View>

            {/* Últimos viajes */}
            <View style={styles.tarjeta}>
              <View style={styles.filaResumen}>
                <Text style={styles.tituloSeccion}>Últimos movimientos</Text>
                <Pressable accessibilityRole="button" onPress={() => router.push("/conductor/cuenta/historial")}>
                  <Text style={styles.variacionTexto}>Historial</Text>
                </Pressable>
              </View>

              {ultimosViajes.length === 0 ? (
                <View style={styles.vacioContenedor}>
                  <Ionicons name="navigate-outline" size={32} color={c.textoSec} />
                  <Text style={styles.vacioTexto}>
                    Aún no registras carreras completadas en este período.
                  </Text>
                </View>
              ) : (
                ultimosViajes.map((viaje, index) => (
                  <View
                    key={viaje.id}
                    style={[
                      styles.filaViaje,
                      index === ultimosViajes.length - 1 && styles.sinBorde,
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

            {/* Saldo de Billetera Digital */}
            <View style={styles.tarjetaBilletera}>
              <Ionicons name="wallet-outline" size={22} color={c.primario} />
              <View style={{ flex: 1 }}>
                <Text style={styles.saldoTitulo}>Saldo operativo en billetera</Text>
                <Text style={styles.saldoTexto}>
                  S/ {saldoBilletera.toFixed(2)}
                </Text>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const crearEstilos = (c: ColoresConductor) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.fondo,
    },
    scrollContent: {
      paddingHorizontal: 18,
      paddingTop: 16,
      paddingBottom: 30,
    },
    cargandoContenedor: {
      paddingVertical: 60,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
    },
    cargandoTexto: {
      fontSize: 14,
      color: c.textoSec,
    },
    errorContenedor: {
      paddingVertical: 40,
      alignItems: "center",
      gap: 12,
    },
    errorTexto: {
      fontSize: 14,
      color: c.error,
      textAlign: "center",
    },
    botonReintentar: {
      backgroundColor: c.primario,
      paddingHorizontal: 20,
      paddingVertical: 10,
      borderRadius: 12,
      marginTop: 8,
    },
    botonReintentarTexto: {
      color: "#FFFFFF",
      fontWeight: "700",
      fontSize: 14,
    },
    portada: { padding: 16, gap: 5, backgroundColor: c.primarioSuave, borderRadius: 12 },
    tarjeta: { marginTop: 22, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.borde },
    filaResumen: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    montoGrande: {
      fontSize: 26,
      fontWeight: "800",
      color: c.texto,
    },
    variacionTexto: {
      fontSize: 12,
      fontWeight: "700",
      color: c.primario,
    },
    filaDatos: {
      flexDirection: "row",
      marginTop: 16,
      paddingTop: 14,

    },
    dato: {
      flex: 1,
    },
    datoEtiqueta: {
      fontSize: 11,
      color: c.textoSec,
    },
    datoValor: {
      marginTop: 4,
      fontSize: 15,
      fontWeight: "700",
      color: c.texto,
    },
    tituloSeccion: {
      fontSize: 15,
      fontWeight: "700",
      color: c.texto,
    },
    subtituloSeccion: {
      marginTop: 2,
      fontSize: 11,
      color: c.textoSec,
    },
    grafico: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: "space-between",
      marginTop: 18,
      height: ALTURA_MAXIMA_BARRA + 36,
    },
    columnaBarra: {
      flex: 1,
      alignItems: "center",
    },
    montoBarra: {
      fontSize: 10,
      color: c.textoSec,
      marginBottom: 4,
      height: 12,
    },
    barra: {
      width: 14,
      borderRadius: 7,
    },
    diaEtiqueta: {
      marginTop: 6,
      fontSize: 11,
      color: c.textoSec,
    },
    filaViaje: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.borde,
    },
    sinBorde: {
      borderBottomWidth: 0,
    },
    iconoViaje: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.primarioSuave,
    },
    textosViaje: {
      flex: 1,
    },
    rutaViaje: {
      fontSize: 13,
      fontWeight: "600",
      color: c.texto,
    },
    fechaViaje: {
      marginTop: 2,
      fontSize: 11,
      color: c.textoSec,
    },
    montoViaje: {
      fontSize: 14,
      fontWeight: "700",
      color: c.texto,
    },
    vacioContenedor: {
      paddingVertical: 24,
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    vacioTexto: {
      fontSize: 13,
      color: c.textoSec,
      textAlign: "center",
    },
    tarjetaBilletera: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.borde,
      marginBottom: 20,
    },
    saldoTitulo: {
      fontSize: 12,
      color: c.textoSec,
    },
    saldoTexto: {
      fontSize: 16,
      fontWeight: "800",
      color: c.texto,
      marginTop: 2,
    },
  });
