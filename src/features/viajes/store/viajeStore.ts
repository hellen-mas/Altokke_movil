import { create } from "zustand";
import { viajeService } from "../services/viajeService";
import { crearEstadoViajePasajero } from "./estadoViajePasajero";

export type { MetodoPago, TipoServicio } from "./estadoViajePasajero";

export const useViajeStore = create(crearEstadoViajePasajero(viajeService));
