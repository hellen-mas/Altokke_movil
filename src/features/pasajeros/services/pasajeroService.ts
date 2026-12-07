import { ErrorCuenta, normalizarTelefonoPeruano } from "@/features/autenticacion/utils/estadoPerfil";
import { esTelefonoValido } from "@/shared/utils/validaciones";
import { crearColaPorCuenta } from "../utils/colaPreferencias";
import { supabase } from "@/shared/api/supabase";

export interface DireccionGuardada {
  id: string;
  nombre: string;
  direccion: string;
  icono: string;
  coordenadas?: {
    latitude: number;
    longitude: number;
  };
}

export interface PreferenciasPasajero {
  direcciones?: DireccionGuardada[];
  notificaciones?: {
    promociones?: boolean;
    viaje?: boolean;
    recordatorios?: boolean;
    correo?: boolean;
    push?: boolean;
    sms?: boolean;
    [key: string]: boolean | undefined;
  };
  tema?: "automatico" | "claro" | "oscuro";
  idioma?: string;
  unidades?: "km" | "mi";
  mapaEstilo?: "estandar" | "satelite";
  metodo_pago?: "efectivo" | "yape" | "plin";
  dni?: string;
  fechaNacimiento?: string;
  genero?: string;
  contactoEmergencia?: {
    nombre: string;
    telefono: string;
  };
  [key: string]: any;
  modoSimple?: boolean;
}

export interface PerfilPasajero {
  id: string;
  nombre: string;
  apellidos: string;
  nombreCompleto: string;
  primerNombre: string;
  correo: string;
  telefono: string;
  fotoUrl: string | null;
  calificacion: number | null;
  viajesCount: number | null;
  dni: string;
  fechaNacimiento: string;
  genero: string;
  contactoEmergencia?: {
    nombre: string;
    telefono: string;
  };
  preferencias: PreferenciasPasajero;
}

function formatearPrimerNombre(nombre: string): string {
  if (!nombre) return "";
  const primer = nombre.trim().split(" ")[0];
  return primer ? primer.charAt(0).toUpperCase() + primer.slice(1).toLowerCase() : "";
}

// Lee las preferencias guardadas en Supabase. Se usa antes de combinarlas
// para no pisar datos con una copia vieja en memoria.
async function obtenerPreferenciasActuales(userId: string): Promise<PreferenciasPasajero> {
  const { data, error } = await supabase
    .from("pasajeros_perfil")
    .select("preferencias")
    .eq("usuario_id", userId)
    .maybeSingle();

  if (error) throw error;
  return (data?.preferencias as PreferenciasPasajero) || {};
}

const encolarPreferencias = crearColaPorCuenta();

async function verificarCuenta(userId: string) {
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== userId) throw new ErrorCuenta("Tu sesión cambió. Inténtalo de nuevo.");
}

function actualizarPreferencias(userId: string, combinar: (actuales: PreferenciasPasajero) => PreferenciasPasajero) {
  return encolarPreferencias(userId, async () => {
    await verificarCuenta(userId);
    const preferencias = combinar(await obtenerPreferenciasActuales(userId));
    await verificarCuenta(userId);
    const { data, error } = await supabase.from("pasajeros_perfil")
      .update({ preferencias }).eq("usuario_id", userId).select("usuario_id").maybeSingle();
    if (error) throw error;
    if (!data) throw new ErrorCuenta("No se encontró el perfil para guardar tus preferencias.");
    return preferencias;
  });
}

export const pasajeroService = {
  async obtenerPerfil(userId: string, correo = ""): Promise<PerfilPasajero | null> {
    if (!userId) throw new Error("Se requiere el ID de usuario para obtener su perfil");

    const [usuarioRes, perfilRes, viajesCountRes] = await Promise.all([
      supabase
        .from("usuarios")
        .select("id, nombre, apellidos, telefono, dni, fecha_nacimiento, avatar_url, foto_url")
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("pasajeros_perfil")
        .select("preferencias, calificacion_promedio")
        .eq("usuario_id", userId)
        .maybeSingle(),
      supabase
        .from("viajes")
        .select("id", { count: "exact", head: true })
        .eq("pasajero_id", userId)
        .eq("estado", "finalizado"),
    ]);

    if (usuarioRes.error) throw usuarioRes.error;
    if (perfilRes.error) throw perfilRes.error;
    if (viajesCountRes.error) throw viajesCountRes.error;
    const dataUsuario = usuarioRes.data;
    const dataPerfil = perfilRes.data;
    if (!dataUsuario || !dataPerfil) return null;

    const nombre = dataUsuario.nombre.trim();
    const apellidos = dataUsuario.apellidos.trim();
    const preferencias = (dataPerfil.preferencias as PreferenciasPasajero) || {};

    return {
      id: userId,
      nombre,
      apellidos,
      nombreCompleto: apellidos ? `${nombre} ${apellidos}` : nombre,
      primerNombre: formatearPrimerNombre(nombre),
      correo,
      telefono: dataUsuario.telefono ?? "",
      fotoUrl: dataUsuario.avatar_url || dataUsuario.foto_url || null,
      calificacion: dataPerfil.calificacion_promedio ?? null,
      viajesCount: viajesCountRes.count ?? null,
      dni: dataUsuario.dni ?? "",
      fechaNacimiento: preferencias.fechaNacimiento || dataUsuario.fecha_nacimiento || "",
      genero: preferencias.genero || "",
      contactoEmergencia: preferencias.contactoEmergencia,
      preferencias,
    };
  },

  async actualizarDatosPersonales(
    userId: string,
    datos: {
      nombre?: string;
      apellidos?: string;
      telefono?: string;
      dni?: string;
      fechaNacimiento?: string;
      genero?: string;
      contactoEmergencia?: { nombre: string; telefono: string };
    }
  ): Promise<void> {
    const camposUsuario: { nombre?: string; apellidos?: string; telefono?: string } = {};
    if (datos.nombre !== undefined) camposUsuario.nombre = datos.nombre.trim();
    if (datos.apellidos !== undefined) camposUsuario.apellidos = datos.apellidos.trim();
    if (datos.telefono !== undefined) {
      const telefono = normalizarTelefonoPeruano(datos.telefono);
      if (!esTelefonoValido(telefono)) throw new ErrorCuenta("Ingresa un teléfono peruano de 9 dígitos que empiece en 9.");
      camposUsuario.telefono = telefono;
    }

    if (Object.keys(camposUsuario).length > 0) {
      await verificarCuenta(userId);
      const { error } = await supabase
        .from("usuarios")
        .update(camposUsuario)
        .eq("id", userId);
      if (error?.code === "23505" && camposUsuario.telefono) throw new ErrorCuenta("Este teléfono ya está asociado a otra cuenta.");
      if (error) throw error;
    }

    const nuevasPreferencias: Partial<PreferenciasPasajero> = {};
    if (datos.dni !== undefined) nuevasPreferencias.dni = datos.dni.trim();
    if (datos.fechaNacimiento !== undefined) nuevasPreferencias.fechaNacimiento = datos.fechaNacimiento;
    if (datos.genero !== undefined) nuevasPreferencias.genero = datos.genero;
    if (datos.contactoEmergencia !== undefined) nuevasPreferencias.contactoEmergencia = datos.contactoEmergencia;

    if (Object.keys(nuevasPreferencias).length > 0) {
      await this.guardarPreferencias(userId, nuevasPreferencias);
    }

    if (Object.keys(camposUsuario).length > 0) {
      try {
        await verificarCuenta(userId);
        await supabase.auth.updateUser({ data: camposUsuario });
      } catch {
        // El cambio ya quedó guardado en el perfil del pasajero.
      }
    }
  },

  /**
   * Actualiza las preferencias del pasajero en pasajeros_perfil.
   * Requiere que el registro del perfil ya exista.
   * La operación está restringida al usuario autenticado mediante RLS.
   */
  async guardarPreferencias(
    userId: string,
    nuevasPreferencias: Partial<PreferenciasPasajero>
  ): Promise<PreferenciasPasajero> {
    return actualizarPreferencias(userId, (actuales) => ({ ...actuales, ...nuevasPreferencias }));
  },

  async guardarDireccion(userId: string, direccion: DireccionGuardada): Promise<DireccionGuardada[]> {
    const preferencias = await actualizarPreferencias(userId, (actuales) => {
      const direcciones = [...(actuales.direcciones || [])];
      const index = direcciones.findIndex((d) => d.id === direccion.id);
      if (index >= 0) direcciones[index] = direccion;
      else direcciones.push(direccion);
      return { ...actuales, direcciones };
    });
    return preferencias.direcciones ?? [];
  },

  async eliminarDireccion(userId: string, direccionId: string): Promise<DireccionGuardada[]> {
    const preferencias = await actualizarPreferencias(userId, (actuales) => ({
      ...actuales, direcciones: (actuales.direcciones || []).filter((d) => d.id !== direccionId),
    }));
    return preferencias.direcciones ?? [];
  },
};