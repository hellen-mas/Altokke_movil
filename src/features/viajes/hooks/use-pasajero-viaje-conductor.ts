import { useEffect, useState } from "react";
import { conductorService } from "@/features/conductores/services/conductorService";

export function usePasajeroViajeConductor(viajeId: string | null) {
  const [pasajeroCargado, setPasajeroCargado] = useState<{ viajeId: string; nombre: string | null; foto: string | null; fallo: boolean } | null>(null);
  const [intentoPasajero, setIntentoPasajero] = useState(0);

  useEffect(() => {
    if (!viajeId) return;
    let activo = true;
    conductorService.obtenerPasajeroViaje(viajeId).then(
      (pasajero) => {
        if (activo) setPasajeroCargado({ viajeId, nombre: pasajero?.nombreCompleto || null, foto: pasajero?.fotoUrl ?? null, fallo: false });
      },
      () => {
        if (activo) setPasajeroCargado({ viajeId, nombre: null, foto: null, fallo: true });
      }
    );
    return () => {
      activo = false;
    };
  }, [viajeId, intentoPasajero]);

  const pasajero = pasajeroCargado?.viajeId === viajeId ? pasajeroCargado : null;
  return {
    nombrePasajero: pasajero?.nombre ?? null,
    fotoPasajero: pasajero?.foto ?? null,
    falloPasajero: pasajero?.fallo ?? false,
    reintentarPasajero: () => setIntentoPasajero((intento) => intento + 1),
  };
}
