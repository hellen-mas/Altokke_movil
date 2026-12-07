export const NUMERO_SOPORTE_PASAJERO = "51913714910";

export function normalizarParametro(valor: string | string[] | undefined) {
  const texto = Array.isArray(valor) ? valor.length === 1 ? valor[0] : undefined : valor;
  return texto?.trim() || undefined;
}

type Enlaces = { canOpenURL: (url: string) => Promise<boolean>; openURL: (url: string) => Promise<unknown> };

export async function abrirWhatsAppPasajero(enlaces: Enlaces, mensaje: string, vigente = () => true) {
  const texto = encodeURIComponent(mensaje);
  const opciones = [
    `whatsapp://send?phone=${NUMERO_SOPORTE_PASAJERO}&text=${texto}`,
    `https://wa.me/${NUMERO_SOPORTE_PASAJERO}?text=${texto}`,
  ];
  for (const url of opciones) {
    if (!vigente()) return false;
    try {
      if (await enlaces.canOpenURL(url) && vigente()) {
        await enlaces.openURL(url);
        return true;
      }
    } catch {
      // Si falla la aplicación, prueba abrir el canal web.
    }
  }
  return false;
}
