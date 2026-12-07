import type { Href } from "expo-router";
import type { NombreIconoMenu } from "@/shared/components/ui/FilaOpcionMenu";

/** Rol con el que se pinta una vista compartida entre pasajero y conductor (C-01). */
export type RolCuenta = "pasajero" | "conductor";

/** Texto que aparece debajo del nombre en la tarjeta de perfil. */
export const ETIQUETA_ROL: Record<RolCuenta, string> = {
  pasajero: "Pasajero Altokke",
  conductor: "Conductor Altokke",
};

export interface OpcionCuenta {
  titulo: string;
  icono: NombreIconoMenu;
  descripcion?: string;
  ruta: Href;
}

export interface GrupoOpcionesCuenta {
  titulo: string;
  opciones: OpcionCuenta[];
}
