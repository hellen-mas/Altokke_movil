import type { User } from "@supabase/supabase-js";
import { supabase } from "@/shared/api/supabase";
import { subirFotoAvatar } from "@/shared/utils/avatar";
import { mapearErrorDatabase } from "@/shared/utils/erroresDatabase";
import * as FileSystem from "expo-file-system/legacy";
import {
  TipoDocumento,
  ArchivoSubida,
  DocumentoParaSubir,
  storageService,
} from "@/shared/utils/storageService";

export interface DatosVehiculo {
  placa: string;
  marca: string;
  modelo: string;
  anio: number;
  color: string;
  capacidad: number;
}

export type DocumentoAdjunto = ArchivoSubida;

interface AdjuntosRegistroConductor {
  foto?: string | null;
  dniFrente?: string | null;
  dniReverso?: string | null;
  selfie?: string | null;
  licenciaConducir?: DocumentoAdjunto | null;
  soat?: DocumentoAdjunto | null;
  antecedentesPenales?: DocumentoAdjunto | null;
}

async function ejecutarEtapa<T>(etapa: string, operacion: () => Promise<T>): Promise<T> {
  try {
    return await operacion();
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "CONFIRMAR_CORREO") throw error;
    const mensaje = mapearErrorDatabase(error, "Revisa tu conexión y vuelve a intentarlo.");
    throw new Error(`${etapa}. ${mensaje}`, { cause: error });
  }
}

export interface DatosRegistroConductor extends AdjuntosRegistroConductor {
  correo: string;
  contrasena: string;
  nombre: string;
  apellidos: string;
  telefono: string;
  dni: string;
  /** AAAA-MM-DD */
  fechaNacimiento?: string;
  vehiculo: DatosVehiculo;
}

export const registroConductorService = {
  async asegurarSesionConductor(
    correo: string,
    contrasena: string,
    datosPersonales: { nombre: string; apellidos: string; telefono: string; dni: string; fecha_nacimiento?: string }
  ): Promise<string> {
    const emailNorm = correo.trim().toLowerCase();

    const prepararPerfil = async (usuario: User): Promise<string> => {
      if (usuario.email?.toLowerCase() !== emailNorm) {
        throw new Error("Usa el correo de la cuenta con la que iniciaste sesión.");
      }

      const { data: perfil, error: errorPerfil } = await supabase.from("usuarios")
        .select("rol, dni, estado_cuenta").eq("id", usuario.id).single();
      if (errorPerfil) throw errorPerfil;
      if (perfil.estado_cuenta !== "activo") throw new Error("La cuenta no está disponible.");

      if (perfil.dni) {
        if (perfil.rol !== "conductor" || perfil.dni !== datosPersonales.dni) {
          throw new Error("Esta cuenta ya está registrada con otro perfil.");
        }
      } else {
        const { provider, providers } = usuario.app_metadata;
        const esOAuth = provider === "google" || provider === "apple"
          || (Array.isArray(providers) && (providers.includes("google") || providers.includes("apple")));
        if (perfil.rol !== "conductor" && (perfil.rol !== "pasajero" || !esOAuth)) {
          throw new Error("Esta cuenta no puede registrarse como conductor. Verifica el perfil asociado a tu correo.");
        }

        const { error } = await supabase.rpc("completar_perfil_oauth", {
          p_rol: "conductor",
          p_nombre: datosPersonales.nombre,
          p_apellidos: datosPersonales.apellidos,
          p_telefono: datosPersonales.telefono,
          p_dni: datosPersonales.dni,
          p_fecha_nacimiento: datosPersonales.fecha_nacimiento,
        });
        if (error) throw error;
      }

      return usuario.id;
    };

    const { data: sesionData, error: errorSesion } = await supabase.auth.getSession();
    if (errorSesion) throw errorSesion;
    if (sesionData.session?.user) return prepararPerfil(sesionData.session.user);

    // En un reintento tras cerrar sesión, recuperar la cuenta antes de intentar crearla.
    const credenciales = { email: emailNorm, password: contrasena };
    const sesionExistente = await supabase.auth.signInWithPassword(credenciales);
    if (!sesionExistente.error && sesionExistente.data.session?.user) {
      return prepararPerfil(sesionExistente.data.session.user);
    }
    if (sesionExistente.error?.code === "email_not_confirmed") {
      throw new Error("CONFIRMAR_CORREO", { cause: sesionExistente.error });
    }
    if (sesionExistente.error && sesionExistente.error.code !== "invalid_credentials") {
      throw sesionExistente.error;
    }

    const { data, error } = await supabase.auth.signUp({
      ...credenciales,
      options: { data: { ...datosPersonales, rol: "conductor" } },
    });

    if (!error && data.session?.user) {
      return prepararPerfil(data.session.user);
    }

    const { data: acceso, error: errorAcceso } = await supabase.auth.signInWithPassword({
      email: emailNorm,
      password: contrasena,
    });

    if (!errorAcceso && acceso.user && acceso.session) {
      return prepararPerfil(acceso.user);
    }

    if (errorAcceso?.code === "email_not_confirmed" || errorAcceso?.message?.toLowerCase().includes("email not confirmed")) {
      throw new Error("CONFIRMAR_CORREO", { cause: errorAcceso });
    }

    if (error?.message?.toLowerCase().includes("already registered")) {
      throw new Error(
        "La cuenta ya existe. Ingresa la contraseña correcta para recuperar tu registro.",
        { cause: error }
      );
    }

    if (error) throw error;
    throw new Error("No se pudo iniciar la sesión. Verifica tu correo y contraseña.", { cause: errorAcceso });
  },

  async subirArchivosConductor(
    usuarioId: string,
    archivos: AdjuntosRegistroConductor
  ): Promise<void> {
    if (archivos.foto) {
      const base64 = await FileSystem.readAsStringAsync(archivos.foto, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const resultado = await subirFotoAvatar(archivos.foto, usuarioId, base64);
      if (!resultado.ok || !resultado.url) {
        throw new Error(resultado.error || "No se pudo validar y guardar la foto del conductor.", { cause: resultado.causa });
      }
    }

    const itemsBrutos: { tipo: TipoDocumento; adjunto?: DocumentoAdjunto | string | null }[] = [
      { tipo: "DNI_FRONTAL", adjunto: archivos.dniFrente },
      { tipo: "DNI_POSTERIOR", adjunto: archivos.dniReverso },
      { tipo: "SELFIE", adjunto: archivos.selfie },
      { tipo: "LICENCIA", adjunto: archivos.licenciaConducir },
      { tipo: "SOAT", adjunto: archivos.soat },
      { tipo: "ANTECEDENTES", adjunto: archivos.antecedentesPenales },
    ];

    const loteParaSubir: DocumentoParaSubir[] = [];
    for (const item of itemsBrutos) {
      if (item.adjunto) {
        loteParaSubir.push({
          tipo: item.tipo,
          adjunto: item.adjunto,
        });
      }
    }

    if (loteParaSubir.length > 0) {
      await storageService.subirLoteDocumentos(usuarioId, loteParaSubir);
    }
  },

  async registrarVehiculo(usuarioId: string, vehiculo: DatosVehiculo): Promise<void> {
    const { data: existente, error: errorConsulta } = await supabase
      .from("vehiculos")
      .select("id")
      .eq("conductor_id", usuarioId)
      .eq("placa", vehiculo.placa.trim().toUpperCase())
      .maybeSingle();

    if (errorConsulta) {
      throw errorConsulta;
    }

    if (existente) {
      const { error: errorActualizacion } = await supabase.from("vehiculos").update({
        marca: vehiculo.marca.trim(),
        modelo: vehiculo.modelo.trim(),
        anio: Number(vehiculo.anio),
        color: vehiculo.color.trim(),
        capacidad: Number(vehiculo.capacidad),
      }).eq("id", existente.id).eq("conductor_id", usuarioId);

      if (errorActualizacion) {
        throw errorActualizacion;
      }
      return;
    }

    const { error } = await supabase.from("vehiculos").insert({
      conductor_id: usuarioId,
      placa: vehiculo.placa.trim().toUpperCase(),
      marca: vehiculo.marca.trim(),
      modelo: vehiculo.modelo.trim(),
      anio: Number(vehiculo.anio),
      color: vehiculo.color.trim(),
      capacidad: Number(vehiculo.capacidad),
      activo: false,
    });

    if (error) {
      if (error.code === "23505") throw new Error("Esa placa ya está registrada en otra cuenta.");
      throw error;
    }
  },

  async completarRegistroConductor(datos: DatosRegistroConductor): Promise<string> {
    if (![datos.dniFrente, datos.dniReverso, datos.selfie, datos.licenciaConducir,
      datos.soat, datos.antecedentesPenales].every(Boolean)) {
      throw new Error("Completa todos los documentos requeridos antes de enviar la solicitud.");
    }
    const usuarioId = await ejecutarEtapa("No se pudo preparar la cuenta del conductor", () => this.asegurarSesionConductor(datos.correo, datos.contrasena, {
      nombre: datos.nombre.trim(),
      apellidos: datos.apellidos.trim(),
      telefono: datos.telefono.trim(),
      dni: datos.dni.trim(),
      fecha_nacimiento: datos.fechaNacimiento,
    }));

    await ejecutarEtapa("No se pudo guardar el vehículo", () => this.registrarVehiculo(usuarioId, datos.vehiculo));
    await ejecutarEtapa("No se pudo completar el expediente", () => this.subirArchivosConductor(usuarioId, datos));
    return usuarioId;
  },
};
