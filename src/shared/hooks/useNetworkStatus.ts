import { useEffect, useState, useCallback } from "react";
import NetInfo, { type NetInfoState, NetInfoStateType } from "@react-native-community/netinfo";

export interface AltokkeNetworkState {
  sinConexion: boolean;
  conectado: boolean | null;
  tipoConexion: NetInfoStateType;
  reverificar: () => Promise<boolean>;
}

export function obtenerConectividad(estado: NetInfoState): boolean | null {
  if (estado.isConnected === false || estado.isInternetReachable === false) return false;
  if (estado.isConnected === true && estado.isInternetReachable === true) return true;
  return null;
}

/**
 * Hook de detección de conectividad para Altokke Móvil.
 * Monitorea caídas de señal 3G/4G en Bagua sin provocar render loops infinitos.
 */
export function useNetworkStatus(): AltokkeNetworkState {
  const [conectado, setConectado] = useState<boolean | null>(null);
  const [tipoConexion, setTipoConexion] = useState<NetInfoStateType>(NetInfoStateType.unknown);

  useEffect(() => {
    return NetInfo.addEventListener((estado) => {
      setConectado(obtenerConectividad(estado));
      setTipoConexion(estado.type);
    });
  }, []);

  const reverificar = useCallback(async (): Promise<boolean> => {
    try {
      const estado = await NetInfo.refresh();
      return obtenerConectividad(estado) === true;
    } catch (err) {
      console.warn("Aviso al refrescar conexión:", err);
      return false;
    }
  }, []);

  return {
    sinConexion: conectado === false,
    conectado,
    tipoConexion,
    reverificar,
  };
}
