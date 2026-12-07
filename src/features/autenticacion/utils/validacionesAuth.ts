import { reglaCorreo, reglaPasswordSegura } from "@/shared/utils/validacionesEsquemas";
import * as yup from "yup";

export const esquemaNuevaContrasena = yup.object({
  password: reglaPasswordSegura,
  confirmPassword: yup
    .string()
    .required("Requerido")
    .oneOf([yup.ref("password")], "Las contraseñas no coinciden"),
});

// Comparte la validación de correo entre login y recuperación de cuenta
export const esquemaCorreo = reglaCorreo;

export const esquemaLogin = yup.object({
  correo: esquemaCorreo,
  contrasena: yup.string()
    .required("Ingresa tu contraseña")
    .test("no-vacia", "Ingresa tu contraseña", (val) => Boolean(val?.trim())),
});

export const esquemaRecuperar = yup.object({
  correo: esquemaCorreo,
});

export type TipoDatosLogin = yup.InferType<typeof esquemaLogin>;
export type TipoDatosRecuperar = yup.InferType<typeof esquemaRecuperar>;
