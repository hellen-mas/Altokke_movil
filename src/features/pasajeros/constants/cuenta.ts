export const METODOS_PAGO = [
  { id: "efectivo", nombre: "Efectivo", descripcion: "Pagas directamente al conductor" },
  { id: "yape", nombre: "Yape", descripcion: "Pago con tu app Yape" },
  { id: "plin", nombre: "Plin", descripcion: "Pago con tu app Plin" },
] as const;

export type IdMetodoPago = (typeof METODOS_PAGO)[number]["id"];
