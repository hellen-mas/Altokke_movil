import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Hook para prevenir doble toque o ejecuciones concurrentes en botones/acciones asíncronas
 */
export function useAsyncLock() {
  const [bloqueado, setBloqueado] = useState(false);
  const cerrojoRef = useRef(false);
  const montadoRef = useRef(true);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
    };
  }, []);

  const ejecutarSeguro = useCallback(
    async <T>(accion: () => Promise<T>): Promise<T | undefined> => {
      if (cerrojoRef.current || !montadoRef.current) return undefined;
      cerrojoRef.current = true;
      setBloqueado(true);
      try {
        return await accion();
      } finally {
        cerrojoRef.current = false;
        if (montadoRef.current) setBloqueado(false);
      }
    },
    []
  );

  return {
    bloqueado,
    cerrojoRef,
    ejecutarSeguro,
  };
}
