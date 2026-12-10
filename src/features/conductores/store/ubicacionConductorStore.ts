// Última posición y problema del GPS del conductor, compartidos por rastreo, alertas y pantallas.
import { create } from "zustand";
import type { ProblemaGps } from "@/features/conductores/utils/modoGps";

type Posicion = { latitude: number; longitude: number };

type EstadoUbicacion = {
  posicion: Posicion | null;
  horaPosicion: number;
  problema: ProblemaGps | null;
  /** Al cambiar, el rastreo se vuelve a crear */
  intento: number;
  setPosicion: (posicion: Posicion, hora: number) => void;
  setProblema: (problema: ProblemaGps | null) => void;
  envioCorrecto: () => void;
  reintentar: () => void;
  limpiar: () => void;
};

export const useUbicacionConductor = create<EstadoUbicacion>((set) => ({
  posicion: null,
  horaPosicion: 0,
  problema: null,
  intento: 0,
  setPosicion: (posicion, hora) => set((estado) =>
    hora > estado.horaPosicion ? { posicion, horaPosicion: hora } : estado),
  setProblema: (problema) => set({ problema }),
  // Un envío correcto solo borra los fallos de lectura o de envío, no los avisos de permisos
  envioCorrecto: () =>
    set((estado) =>
      estado.problema === "sin_envio" || estado.problema === "sin_gps" ? { problema: null } : estado
    ),
  reintentar: () => set((estado) => ({ intento: estado.intento + 1 })),
  limpiar: () => set({ posicion: null, horaPosicion: 0, problema: null }),
}));
