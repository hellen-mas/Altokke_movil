import { usePerfilPasajero } from "@/features/pasajeros/hooks/use-perfil-pasajero";
import { PantallaCuenta, type GrupoOpcionesCuenta } from "@/shared/components/cuenta";

const GRUPOS_PASAJERO: GrupoOpcionesCuenta[] = [
  {
    titulo: "Cuenta y seguridad",
    opciones: [
      { titulo: "Información personal", icono: "person-outline", ruta: "/cuenta/informacion-personal" },
      { titulo: "Seguridad", icono: "shield-checkmark-outline", ruta: "/cuenta/seguridad" },
      { titulo: "Métodos de pago", icono: "card-outline", ruta: "/cuenta/metodos-pago" },
      { titulo: "Direcciones guardadas", icono: "location-outline", ruta: "/cuenta/direcciones" },
    ],
  },
  {
    titulo: "Preferencias y soporte",
    opciones: [
      { titulo: "Notificaciones", icono: "notifications-outline", ruta: "/cuenta/notificaciones" },
      { titulo: "Configuración", icono: "settings-outline", ruta: "/cuenta/configuracion" },
      { titulo: "Libro de Reclamaciones", icono: "book-outline", ruta: "/reclamaciones" },
    ],
  },
];

export default function CuentaPasajero() {
  const { perfil } = usePerfilPasajero();

  return (
    <PantallaCuenta
      rol="pasajero"
      perfil={{
        nombre: perfil?.nombreCompleto || perfil?.primerNombre || "Pasajero",
        foto: perfil?.fotoUrl || null,
        calificacion: perfil?.calificacion ?? 5,
        viajes: perfil?.viajesCount ?? 0,
      }}
      rutaEditarPerfil="/cuenta/informacion-personal"
      rutaConfiguracion="/cuenta/configuracion"
      grupos={GRUPOS_PASAJERO}
    />
  );
}
