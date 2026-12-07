import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { borradorSeguro, hayBorrador } from "@/features/conductores/utils/borradorRegistro";
import { ArchivoDocumento } from "@/features/conductores/types/conductor";

interface DatosFormularioConductor {
  nombre: string;
  apellidos: string;
  dni: string;
  fechaNacimiento: Date | null;
  correo: string;
  contrasena: string;
  confirmarContrasena: string;
  telefono: string;
  codigo: string;
  foto: string | null;
  dniFrente: string | null;
  dniReverso: string | null;
  selfie: string | null;
  licenciaConducir: ArchivoDocumento | null;
  soat: ArchivoDocumento | null;
  antecedentesPenales: ArchivoDocumento | null;
  placa: string;
  marca: string;
  modelo: string;
  anio: string;
  color: string;
  capacidad: string;
  confirmacionVeracidad: boolean;
  terminosCondiciones: boolean;
}

const estadoInicial: DatosFormularioConductor = {
  nombre: "",
  apellidos: "",
  dni: "",
  fechaNacimiento: null,
  correo: "",
  contrasena: "",
  confirmarContrasena: "",
  telefono: "",
  codigo: "",
  foto: null,
  dniFrente: null,
  dniReverso: null,
  selfie: null,
  licenciaConducir: null,
  soat: null,
  antecedentesPenales: null,
  placa: "",
  marca: "",
  modelo: "",
  anio: "",
  color: "",
  capacidad: "",
  confirmacionVeracidad: false,
  terminosCondiciones: false,
};

// 1. zustand_base - estado global con los 25 campos
interface ConductorStore extends DatosFormularioConductor {
  actualizarFormulario: (datos: Partial<DatosFormularioConductor>) => void;
  /** true cuando se recuperaron datos de una vez anterior */
  borradorRecuperado: boolean;
  // 5. zustand_limpieza - resetea el formulario al terminar
  limpiarFormulario: () => void;
}

// 1. zustand_base - hook compartido entre las 5 pantallas
export const useRegistroConductor = create<ConductorStore>()(
  persist(
    (set) => ({
      ...estadoInicial,
      borradorRecuperado: false,
      actualizarFormulario: (datos) => set(datos),
      // Al terminar o cerrar sesión también se vacía lo guardado en el celular
      limpiarFormulario: () => set({ ...estadoInicial, borradorRecuperado: false }),
    }),
    {
      name: "altokke.registro-conductor.borrador",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (estado) => borradorSeguro(estado),
      merge: (guardado, actual) => ({
        ...actual,
        ...(guardado as Partial<DatosFormularioConductor>),
        borradorRecuperado: hayBorrador(guardado),
      }),
    }
  )
);
