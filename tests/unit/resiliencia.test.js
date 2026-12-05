import assert from "node:assert/strict";
import test from "node:test";
import { queryClient } from "../../src/shared/api/queryClient.ts";
import { mapearErrorDatabase } from "../../src/shared/utils/erroresDatabase.ts";

test("reintenta una consulta transitoria hasta obtener el resultado", async () => {
  let intentos = 0;
  const resultado = await queryClient.fetchQuery({
    queryKey: ["transitorio"],
    retryDelay: 0,
    queryFn: async () => {
      if (++intentos === 1) throw { status: 503 };
      return "actualizado";
    },
  });
  assert.equal(resultado, "actualizado");
  assert.equal(intentos, 2);
});

test("acota los reintentos y evita repetir errores de autorización o ausencia", async () => {
  for (const [error, esperados] of [
    [new TypeError("Network request failed"), 3],
    [{ status: 401 }, 1],
    [{ status: 403 }, 1],
    [{ status: 404 }, 1],
    [{ code: "PGRST116" }, 1],
  ]) {
    let intentos = 0;
    await assert.rejects(
      queryClient.fetchQuery({
        queryKey: ["fallo"],
        retryDelay: 0,
        queryFn: async () => {
          intentos++;
          throw error;
        },
      }),
      (recibido) => recibido === error
    );
    assert.equal(intentos, esperados);
  }
});

test("traduce errores técnicos y conserva mensajes de usuario con puntuación", () => {
  assert.equal(mapearErrorDatabase({ message: "User not found" }), "La cuenta solicitada no está disponible.");
  assert.equal(mapearErrorDatabase("Invalid input syntax for type uuid"), "Revisa el formato de los datos ingresados.");
  assert.equal(mapearErrorDatabase("Permission denied for table usuarios"), "No cuentas con los permisos necesarios para realizar esta acción.");
  assert.equal(mapearErrorDatabase("Bucket not found"), "El almacenamiento de archivos no está disponible en este momento.");
  const mensaje = "¿Revisaste el importe? ¡El descuento es del 25%!";
  assert.equal(mapearErrorDatabase(mensaje), mensaje);
  assert.equal(mapearErrorDatabase({ message: "Unhandled provider failure" }, "Vuelve a intentarlo."), "Vuelve a intentarlo.");
});
