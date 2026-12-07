export function crearColaPorCuenta() {
  const pendientes = new Map<string, Promise<unknown>>();
  return function encolar<T>(cuenta: string, tarea: () => Promise<T>): Promise<T> {
    const anterior = pendientes.get(cuenta) ?? Promise.resolve();
    const resultado = anterior.catch(() => {}).then(tarea);
    pendientes.set(cuenta, resultado);
    const limpiar = () => {
      if (pendientes.get(cuenta) === resultado) pendientes.delete(cuenta);
    };
    void resultado.then(limpiar, limpiar);
    return resultado;
  };
}
