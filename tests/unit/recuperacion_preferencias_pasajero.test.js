import { Buffer } from "node:buffer";
import assert from "node:assert/strict";
import test from "node:test";
import { crearLimitesOtp, identidadSesion } from "../../src/features/autenticacion/utils/recuperacion.ts";
import { validarFortalezaPassword } from "../../src/features/autenticacion/utils/fortalezaPassword.ts";
import { crearColaPorCuenta } from "../../src/features/pasajeros/utils/colaPreferencias.ts";

test("C2-07 cooldown por correo con reloj absoluto y reinicio después del bloqueo", () => {
  let ahora = 1000;
  const otp = crearLimitesOtp(() => ahora);
  otp.registrarEnvio(" A@ejemplo.com ");
  assert.equal(otp.estado("a@ejemplo.com").segundos, 58);
  for (let i = 0; i < 5; i++) otp.registrarFallo("a@ejemplo.com");
  assert.equal(otp.estado("a@ejemplo.com").bloqueo, 300);
  assert.equal(otp.estado("b@ejemplo.com").restantes, 5);
  ahora += 300000;
  assert.equal(otp.estado("a@ejemplo.com").segundos, 0);
  assert.equal(otp.estado("a@ejemplo.com").restantes, 5);
});

test("C2-07 el marcador distingue la cuenta y la sesión sin almacenar el token", () => {
  const sesion = (usuario, id) => ({
    user: { id: usuario }, access_token: "cabecera." + Buffer.from(JSON.stringify({ session_id: id })).toString("base64url") + ".firma",
  });
  assert.equal(identidadSesion(sesion("A", "primera")), "A:primera");
  assert.notEqual(identidadSesion(sesion("A", "primera")), identidadSesion(sesion("A", "segunda")));
  assert.notEqual(identidadSesion(sesion("A", "primera")), identidadSesion(sesion("B", "primera")));
});

test("C2-07 serializa escrituras de la misma cuenta y libera la cola ante fallos", async () => {
  const encolar = crearColaPorCuenta();
  const eventos = [];
  let liberar;
  const demora = new Promise((resolver) => { liberar = resolver; });
  const a = encolar("A", async () => { eventos.push("inicio"); await demora; throw Error("red"); });
  const b = encolar("A", async () => { eventos.push("A"); });
  await encolar("B", async () => { eventos.push("B"); });
  assert.deepEqual(eventos, ["inicio", "B"]);
  liberar();
  await assert.rejects(a, /red/);
  await b;
  assert.deepEqual(eventos, ["inicio", "B", "A"]);
  assert.equal(validarFortalezaPassword("Ab1234!?").valida, true);
  assert.equal(validarFortalezaPassword("ab123456").valida, false);
});
