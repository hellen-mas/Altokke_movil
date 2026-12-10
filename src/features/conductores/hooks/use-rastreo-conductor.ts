import { useUserId } from "@/features/autenticacion/hooks/useAuth";
import { usePerfilConductor } from "@/features/conductores/hooks/use-perfil-conductor";
import { useViajeConductor } from "@/features/conductores/hooks/use-viaje-conductor";
import {
  detenerRastreoSegundoPlano,
  iniciarRastreoSegundoPlano,
  publicarPosicionConductor,
  revisarImpedimentoGps,
} from "@/features/conductores/services/rastreoGpsConductor";
import { useUbicacionConductor } from "@/features/conductores/store/ubicacionConductorStore";
import { decidirModoGps, type ProblemaGps } from "@/features/conductores/utils/modoGps";
import * as Location from "expo-location";
import { useEffect } from "react";
import { AppState } from "react-native";

const OPCIONES = {
  viaje: { accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 15 },
  disponible: { accuracy: Location.Accuracy.Balanced, timeInterval: 8000, distanceInterval: 10 },
};

/**
 * Único publicador de la ubicación del conductor. Vive en el layout del módulo, así
 * cambiar de pantalla no corta el rastreo: depende del viaje y la disponibilidad.
 */
export function useRastreoConductor(habilitado: boolean) {
  const userId = useUserId();
  const { perfil } = usePerfilConductor();
  const { estado: estadoViaje } = useViajeConductor();
  const intento = useUbicacionConductor((estado) => estado.intento);
  const modo = decidirModoGps({ userId, habilitado, estadoViaje, enLinea: perfil.enLinea });

  useEffect(() => {
    if (!modo) return;
    // El servicio en segundo plano solo existe mientras hay un viaje
    if (modo !== "viaje") void detenerRastreoSegundoPlano();
    if (modo === "apagado" || !userId) {
      useUbicacionConductor.getState().limpiar();
      return;
    }

    let vigente = true;
    let suscripcion: Location.LocationSubscription | null = null;
    const avisar = (problema: ProblemaGps | null) => {
      if (vigente) useUbicacionConductor.getState().setProblema(problema);
    };

    let publicaEnSegundoPlano = false;
    const publicar = async (posicion: Location.LocationObject) => {
      const { coords, timestamp } = posicion;
      if (!vigente || !Number.isFinite(timestamp) || Date.now() - timestamp > 30000) return;
      useUbicacionConductor
        .getState()
        .setPosicion({ latitude: coords.latitude, longitude: coords.longitude }, timestamp);
      if (publicaEnSegundoPlano) return;
      try {
        const enviado = await publicarPosicionConductor(userId, posicion);
        if (vigente && enviado) useUbicacionConductor.getState().envioCorrecto();
      } catch (error) {
        console.warn("No se pudo transmitir la ubicación:", error);
        avisar("sin_envio");
      }
    };

    const iniciar = async () => {
      try {
        const impedimento = await revisarImpedimentoGps(true);
        if (!vigente) return;
        if (impedimento) return avisar(impedimento);

        let limite: ProblemaGps | null = null;
        if (modo === "viaje") {
          const resultado = await iniciarRastreoSegundoPlano(userId);
          if (!vigente) return;
          publicaEnSegundoPlano = resultado === "activo";
          if (!publicaEnSegundoPlano) {
            limite = resultado === "sin_permiso_bg" ? "sin_permiso_bg" : "solo_primer_plano";
          }
        }

        const nueva = await Location.watchPositionAsync(
          OPCIONES[modo],
          (posicion) => void publicar(posicion),
          () => avisar("sin_gps")
        );
        // Si se canceló mientras se creaba, se retira para no dejar un watcher huérfano
        if (!vigente) return nueva.remove();
        suscripcion = nueva;
        avisar(limite);
      } catch (error) {
        console.warn("No se pudo iniciar el GPS del conductor:", error);
        avisar("sin_gps");
      }
    };

    // Detecta si apagan el GPS o quitan el permiso, y se recupera solo cuando vuelven
    const vigilar = async () => {
      const impedimento = await revisarImpedimentoGps(false).catch(() => null);
      if (!vigente) return;
      const { problema, reintentar } = useUbicacionConductor.getState();
      if (impedimento) avisar(impedimento);
      else if (problema === "gps_apagado" || problema === "sin_permiso") reintentar();
    };

    void iniciar();
    const intervalo = setInterval(() => void vigilar(), 15000);
    const app = AppState.addEventListener("change", (estado) => {
      if (estado === "active") void vigilar();
    });

    return () => {
      vigente = false;
      clearInterval(intervalo);
      app.remove();
      suscripcion?.remove();
    };
  }, [modo, userId, intento]);
}
