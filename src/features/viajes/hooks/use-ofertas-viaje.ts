import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useNavigation } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSeguimientoViaje } from "../context/ViajeContext";
import { contraofertaService, type ContraofertaViaje, type ResultadoSeleccionOferta } from "../services/contraofertaService";
import { useViajeStore } from "../store/viajeStore";
import { crearRefrescoOfertas, ofertasVisibles, ofertaSinCambios } from "../utils/operacionesViajePasajero";
import type { ViajePasajero } from "../utils/viajePasajero";

const SIN_OFERTAS: ContraofertaViaje[] = [];

export function useOfertasViaje(viajeId: string | null, versionCuenta: number) {
  const enfocada = useIsFocused();
  const navegacion = useNavigation();
  const { appActiva } = useSeguimientoViaje();
  const queryClient = useQueryClient();
  const operacion = useViajeStore((s) => s.operacion);
  const ignoradas = useViajeStore((s) => s.ofertasIgnoradas);
  const recuperacion = useViajeStore((s) => s.recuperacion);
  const viaje = useViajeStore((s) => s.viajeActivo);
  const [confirmacion, setConfirmacion] = useState<{ oferta: ResultadoSeleccionOferta; viaje: ViajePasajero } | null>(null);
  const [conexion, setConexion] = useState<"conectando" | "conectada" | "interrumpida">("conectando");
  const visible = Boolean(viajeId && enfocada && appActiva);
  const clave = ["ofertas-pasajero", versionCuenta, viajeId] as const;
  const consulta = useQuery({
    queryKey: clave,
    enabled: visible && conexion !== "conectando",
    queryFn: ({ signal }) => viajeId ? contraofertaService.obtenerOfertasViaje(viajeId, signal) : SIN_OFERTAS,
    staleTime: 0,
    retry: false,
  });

  useEffect(() => {
    if (!viajeId || !visible) return;
    let activo = true;
    let recibioEstado = false;
    const vigente = () => {
      const actual = useViajeStore.getState();
      return activo && actual.versionCuenta === versionCuenta && actual.viajeActivo?.id === viajeId;
    };
    const filtros = { queryKey: ["ofertas-pasajero", versionCuenta, viajeId], exact: true };
    const refresco = crearRefrescoOfertas(
      () => queryClient.cancelQueries(filtros),
      async () => { if (vigente()) await queryClient.invalidateQueries(filtros); },
    );
    const retirar = contraofertaService.suscribirOfertas(viajeId, () => {
      if (vigente()) void refresco.refrescar();
    }, (conectado) => {
      if (!vigente()) return;
      const anterior = queryClient.getQueryState(filtros.queryKey);
      setConexion(conectado ? "conectada" : "interrumpida");
      if (conectado && (recibioEstado || anterior?.fetchStatus === "fetching" || anterior?.data !== undefined)) {
        void refresco.refrescar();
      }
      recibioEstado = true;
    });
    return () => {
      activo = false;
      refresco.detener();
      retirar();
      void queryClient.cancelQueries(filtros);
    };
  }, [visible, viajeId, versionCuenta, queryClient]);

  const [ahora, cambiarReloj] = useState(Date.now);
  const ofertas = ofertasVisibles(consulta.data ?? SIN_OFERTAS, ignoradas, Math.max(ahora, consulta.dataUpdatedAt));
  const siguienteVencimiento = Math.min(...ofertas.map((oferta) => Date.parse(oferta.expira_en)));

  useEffect(() => {
    if (!visible || !Number.isFinite(siguienteVencimiento)) return;
    const reloj = setTimeout(() => cambiarReloj(Date.now()),
      Math.max(0, siguienteVencimiento - Date.now()));
    return () => clearTimeout(reloj);
  }, [visible, siguienteVencimiento]);

  const aceptar = async (oferta: ContraofertaViaje) => {
    if (!viajeId || !visible) return;
    const anterior = useViajeStore.getState();
    const liberar = anterior.bloquearOperacion({ tipo: "oferta", viajeId, ofertaId: oferta.id }, versionCuenta);
    if (!liberar) return;

    try {
      const lista = queryClient.getQueryData<ContraofertaViaje[]>(clave) ?? SIN_OFERTAS;
      const vigente = ofertasVisibles(lista, anterior.ofertasIgnoradas, Date.now()).find(({ id }) => id === oferta.id);
      if (!vigente || !ofertaSinCambios(oferta, vigente)) {
        Alert.alert("Revisa la oferta", vigente ? "La tarifa cambió." : "La oferta venció o ya no está disponible.");
        void consulta.refetch();
        return;
      }

      setConfirmacion(null);
      const resultado = await contraofertaService.seleccionarOferta(oferta.id);
      const actual = useViajeStore.getState();
      if (actual.versionCuenta !== versionCuenta || actual.viajeActivo?.id !== viajeId) return;

      const mostrar = navegacion.isFocused();
      if (resultado.tipo === "aceptada" && resultado.oferta.viaje_id === viajeId) {
        if (mostrar && actual.viajeActivo.estado === "buscando") {
          setConfirmacion({ oferta: resultado.oferta, viaje: actual.viajeActivo });
        }
        if (mostrar && resultado.oferta.tarifa_final !== vigente.tarifa_ofertada) {
          Alert.alert("Cambió la tarifa de la oferta", `La tarifa acordada es S/ ${resultado.oferta.tarifa_final.toFixed(2)}.`);
        }
      } else if (resultado.tipo === "noDisponible" || resultado.tipo === "rechazada") {
        if (mostrar) {
          Alert.alert(resultado.tipo === "noDisponible" ? "Oferta no disponible" : "No se pudo aceptar", resultado.mensaje);
          void consulta.refetch();
        }
      } else if (mostrar) {
        Alert.alert("Aceptación sin confirmar", "Estamos verificando el estado del viaje.");
      }

      // La navegación depende del viaje verificado, incluso si la respuesta del RPC fue exitosa.
      await actual.recuperarViajeActivo({ silenciosa: true });
    } finally {
      liberar();
    }
  };

  return {
    ofertas,
    confirmada: confirmacion?.viaje === viaje ? confirmacion.oferta : null,
    cargando: visible && consulta.isPending && !consulta.isError,
    error: consulta.isError,
    tieneDatosPrevios: consulta.data !== undefined,
    conexion,
    accionesBloqueadas: Boolean(operacion) || recuperacion !== "existente",
    aceptandoOfertaId: operacion?.tipo === "oferta" ? operacion.ofertaId : null,
    aceptar,
    ignorar: (id: string) => {
      if (viajeId) useViajeStore.getState().ignorarOferta(id, viajeId, versionCuenta);
    },
    reintentar: () => { if (visible) void consulta.refetch(); },
  };
}
