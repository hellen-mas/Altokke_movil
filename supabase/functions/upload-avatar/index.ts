/// <reference path="../deno.d.ts" />
import { createClient } from "@supabase/supabase-js";
import {
  calcularSha256Hex,
  esOrigenWebReal,
  obtenerIpCliente,
  validarTurnstile,
} from "../_shared/seguridad.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, cf-turnstile-response",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

const respuestaJson = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: corsHeaders });

function base64ABytes(base64: string): Uint8Array<ArrayBuffer> {
  const limpio = base64.replace(/^data:image\/(?:jpeg|jpg|png|webp);base64,/i, "").trim();
  if (!limpio || limpio.length > Math.ceil((MAX_AVATAR_BYTES * 4) / 3) + 16) {
    throw new Error("IMAGEN_INVALIDA");
  }
  const binario = atob(limpio);
  const bytes = new Uint8Array(new ArrayBuffer(binario.length));
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  return bytes;
}

function detectarFormatoImagen(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length < 12 || bytes.length > MAX_AVATAR_BYTES) {
    return null;
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff === "RIFF" && webp === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

async function validarContenidoImagen(file: File, user: string, secret: string): Promise<boolean> {
  const form = new FormData();
  form.append("media", file);
  form.append("models", "nudity-2.0,wad");
  form.append("api_user", user);
  form.append("api_secret", secret);

  const res = await fetch("https://api.sightengine.com/1.0/check.json", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(9000),
  });

  if (!res.ok) {
    throw new Error("FALLO_MODERACION");
  }

  const data = await res.json() as {
    status?: string;
    nudity?: { none?: number };
    weapon?: number;
    drugs?: number;
  };
  if (data.status === "failure") {
    throw new Error("FALLO_MODERACION");
  }

  const sinDesnudez = typeof data.nudity?.none === "number" ? data.nudity.none : 1;
  const armas = typeof data.weapon === "number" ? data.weapon : 0;
  const drogas = typeof data.drugs === "number" ? data.drugs : 0;

  return sinDesnudez >= 0.4 && armas <= 0.6 && drogas <= 0.6;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return respuestaJson({ error: "Método no permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return respuestaJson({ error: "Configuración de servidor incompleta." }, 500);
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    let fileBytes: Uint8Array<ArrayBuffer> | null = null;
    let userId: string | null = null;
    let validateOnly = false;
    let turnstileToken: string | undefined;

    if (contentType.includes("application/json")) {
      const jsonRaw: unknown = await req.json().catch(() => null);
      if (!jsonRaw || typeof jsonRaw !== "object" || Array.isArray(jsonRaw)) {
        return respuestaJson({ error: "Solicitud JSON inválida." }, 400);
      }
      const json = jsonRaw as Record<string, unknown>;
      userId = typeof json.userId === "string" ? json.userId.trim() : null;
      validateOnly = Boolean(json.validateOnly);
      turnstileToken = typeof json.turnstileToken === "string"
        ? json.turnstileToken.trim()
        : (req.headers.get("cf-turnstile-response")?.trim() || undefined);

      if (typeof json.base64 === "string") {
        try {
          fileBytes = base64ABytes(json.base64);
        } catch {
          return respuestaJson({ error: "La imagen enviada no es un archivo Base64 válido o supera 2 MB." }, 400);
        }
      }
    } else {
      const form = await req.formData().catch(() => null);
      if (!form) {
        return respuestaJson({ error: "Formulario inválido." }, 400);
      }
      const archivoForm = form.get("file");
      const rawUserId = form.get("userId");
      userId = typeof rawUserId === "string" ? rawUserId.trim() : null;
      validateOnly = form.get("validateOnly") === "true";
      turnstileToken = req.headers.get("cf-turnstile-response")?.trim() || undefined;

      if (archivoForm instanceof File) {
        if (archivoForm.size > MAX_AVATAR_BYTES) {
          return respuestaJson({ error: "La imagen supera el máximo permitido de 2 MB." }, 400);
        }
        fileBytes = new Uint8Array(await archivoForm.arrayBuffer());
      }
    }

    if (!fileBytes || (!validateOnly && !userId)) {
      return respuestaJson({ error: "Faltan datos requeridos (imagen o id de usuario)." }, 400);
    }

    const formato = detectarFormatoImagen(fileBytes);
    if (!formato) {
      return respuestaJson({ error: "Formato de imagen no admitido. Usa JPG, PNG o WebP menor a 2 MB." }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (!validateOnly) {
      const authorization = req.headers.get("authorization") || "";
      const token = authorization.replace(/^Bearer\s+/i, "").trim();

      if (!token || !userId) {
        return respuestaJson({ error: "Debes iniciar sesión para subir una fotografía." }, 401);
      }

      const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: { user }, error: authError } = await supabaseAuth.auth.getUser(token);
      if (authError || !user || user.id !== userId) {
        return respuestaJson({ error: "No tienes permiso para modificar esta fotografía." }, 403);
      }

      const { data: usuarioRow } = await supabaseAdmin
        .from("usuarios")
        .select("estado_cuenta")
        .eq("id", userId)
        .maybeSingle();

      if (!usuarioRow || usuarioRow.estado_cuenta !== "activo") {
        return respuestaJson({ error: "La cuenta no está activa." }, 403);
      }
    } else {
      const ip = obtenerIpCliente(req);
      const isDev = Deno.env.get("ENVIRONMENT") === "development" || Deno.env.get("BYPASS_TURNSTILE") === "true";
      const turnstileSecret = Deno.env.get("CF_TURNSTILE_SECRET_KEY") || Deno.env.get("TURNSTILE_SECRET_KEY");

      if (!isDev && turnstileSecret && (turnstileToken || esOrigenWebReal(req))) {
        if (!turnstileToken) {
          return respuestaJson({ error: "Verificación anti-bot requerida para envíos web." }, 403);
        }
        const checkTs = await validarTurnstile(turnstileSecret, turnstileToken, ip, true);
        if (!checkTs.ok) {
          return respuestaJson({ error: checkTs.error ?? "Verificación Turnstile fallida." }, checkTs.status);
        }
      }

      const ipHash = await calcularSha256Hex(`${ip}_altokke_avatar_validate`);
      const { data: rlData, error: rlError } = await supabaseAdmin.rpc("verificar_rate_limit", {
        p_ip_hash: ipHash,
        p_endpoint: "upload-avatar-validate",
        p_max_intentos: 15,
        p_ventana_segundos: 900,
      });

      if (rlError || typeof rlData?.permitido !== "boolean") {
        return respuestaJson({ error: "No se pudo validar el límite de solicitudes." }, 503);
      }
      if (!rlData.permitido) {
        return respuestaJson({ error: "Demasiados intentos de validación. Espera unos minutos." }, 429);
      }
    }

    const apiUser = Deno.env.get("SIGHTENGINE_USER");
    const apiSecret = Deno.env.get("SIGHTENGINE_SECRET");
    if (!apiUser || !apiSecret) {
      return respuestaJson({ error: "Servicio de validación no disponible temporalmente." }, 503);
    }

    const archivoValidado = new File(
      [fileBytes],
      `${userId || "temp"}-${Date.now()}.${formato.ext}`,
      { type: formato.mime },
    );

    try {
      const esApta = await validarContenidoImagen(archivoValidado, apiUser, apiSecret);
      if (!esApta) {
        return respuestaJson({
          error: "La foto seleccionada contiene material no permitido (desnudez, armas o drogas).",
        }, 400);
      }
    } catch (err: unknown) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        return respuestaJson({ error: "La validación de la imagen tardó demasiado tiempo." }, 504);
      }
      return respuestaJson({ error: "No se pudo verificar la imagen en este momento." }, 502);
    }

    if (validateOnly) {
      return respuestaJson({ ok: true, valid: true, message: "Foto verificada y permitida" });
    }

    const nombreArchivo = `${userId}-${crypto.randomUUID()}.${formato.ext}`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from("avatars")
      .upload(nombreArchivo, archivoValidado, { contentType: formato.mime });

    if (uploadError) {
      return respuestaJson({ error: "No se pudo guardar la imagen de perfil." }, 500);
    }

    const { data: { publicUrl } } = supabaseAdmin.storage.from("avatars").getPublicUrl(nombreArchivo);

    const { data: actualizado, error: dbError } = await supabaseAdmin
      .from("usuarios")
      .update({ avatar_url: publicUrl, foto_url: publicUrl })
      .eq("id", userId)
      .eq("estado_cuenta", "activo")
      .select("id")
      .maybeSingle();

    if (dbError || !actualizado) {
      const { error: limpiezaError } = await supabaseAdmin.storage.from("avatars").remove([nombreArchivo]);
      if (limpiezaError) console.error("No se pudo retirar el avatar sin asociar:", limpiezaError.message);
      return respuestaJson({ error: "No se pudo actualizar el perfil del usuario." }, 500);
    }

    return respuestaJson({ url: publicUrl, message: "Avatar actualizado con éxito" });
  } catch {
    return respuestaJson({ error: "Error interno al procesar el avatar." }, 500);
  }
});
