import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { invocarEdgeFunction } from "@/shared/api/supabase";

export interface ResultadoAvatar {
  ok: boolean;
  url?: string;
  error?: string;
  causa?: unknown;
}

function base64Valido(valor?: string): boolean {
  return Boolean(valor && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(valor));
}

export interface InfoFotoSeleccionada {
  uri: string;
  base64?: string;
}

/**
 * Selector y optimizador de foto de perfil (1:1, 400x400 JPEG, calidad 70%)
 */
export async function seleccionarFotoGaleria(): Promise<InfoFotoSeleccionada | null> {
  const resultado = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });

  if (resultado.canceled || !resultado.assets?.[0]?.uri) {
    return null;
  }

  const foto = resultado.assets[0];
  // Algunos dispositivos ignoran el aspect: se recorta al centro para no estirar la foto
  if (![foto.width, foto.height].every(Number.isFinite) || Math.min(foto.width, foto.height) < 1) {
    throw new Error("La imagen seleccionada tiene dimensiones inválidas.");
  }
  const lado = Math.floor(Math.min(foto.width, foto.height));

  const optimizada = await manipulateAsync(
    foto.uri,
    [
      {
        crop: {
          originX: Math.floor((foto.width - lado) / 2),
          originY: Math.floor((foto.height - lado) / 2),
          width: lado,
          height: lado,
        },
      },
      { resize: { width: 400, height: 400 } },
    ],
    { compress: 0.7, format: SaveFormat.JPEG, base64: true }
  );

  if (!optimizada.uri || !base64Valido(optimizada.base64)) {
    throw new Error("No se pudo preparar la imagen seleccionada.");
  }
  return {
    uri: optimizada.uri,
    base64: optimizada.base64 || undefined,
  };
}

/**
 * Valida la moderación de contenido de la foto con Sightengine vía Edge Function
 */
export async function validarFotoModeracion(
  uriOrInfo: string | InfoFotoSeleccionada,
  base64Param?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const base64 = typeof uriOrInfo === "string" ? base64Param : (uriOrInfo.base64 || base64Param);
    if (!base64Valido(base64)) return { ok: false, error: "La imagen seleccionada no es válida." };
    await invocarEdgeFunction("upload-avatar", {
      validateOnly: true,
      base64,
      mimeType: "image/jpeg",
    });
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "La foto no cumple con las políticas de contenido." };
  }
}

/**
 * Sube y valida la foto de perfil en Supabase Storage mediante Edge Function
 */
export async function subirFotoAvatar(
  uriOrInfo: string | InfoFotoSeleccionada,
  userId: string,
  base64Param?: string
): Promise<ResultadoAvatar> {
  try {
    const base64 = typeof uriOrInfo === "string" ? base64Param : (uriOrInfo.base64 || base64Param);
    if (!base64Valido(base64)) return { ok: false, error: "La imagen seleccionada no es válida." };
    const data = await invocarEdgeFunction<{ url: string }>("upload-avatar", {
      userId,
      base64,
      mimeType: "image/jpeg",
    });
    return { ok: true, url: data.url };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Error al subir foto de perfil.", causa: err };
  }
}
