import { TarjetaBilleteraConductor } from "@/features/conductores/components/TarjetaBilleteraConductor";
import { usePerfilConductor } from "@/features/conductores/hooks/use-perfil-conductor";
import { PantallaCuenta, type GrupoOpcionesCuenta } from "@/shared/components/cuenta";

const GRUPOS_CONDUCTOR: GrupoOpcionesCuenta[] = [
  {
    titulo: "Cuenta y seguridad",
    opciones: [
      { titulo: "Información personal", icono: "person-outline", ruta: "/conductor/cuenta/informacion-personal" },
      { titulo: "Vehículo", icono: "car-outline", ruta: "/conductor/cuenta/vehiculo" },
      { titulo: "Documentos", icono: "document-text-outline", ruta: "/conductor/cuenta/documentos" },
      { titulo: "Seguridad", icono: "shield-checkmark-outline", ruta: "/conductor/cuenta/seguridad" },
    ],
  },
  {
    titulo: "Actividad y soporte",
    opciones: [
      { titulo: "Historial", icono: "time-outline", ruta: "/conductor/cuenta/historial" },
      { titulo: "Configuración", icono: "settings-outline", ruta: "/conductor/cuenta/configuracion" },
      { titulo: "Centro de ayuda", icono: "help-circle-outline", ruta: "/conductor/cuenta/centro-ayuda" },
    ],
  },
];

export default function CuentaConductor() {
  const { perfil } = usePerfilConductor();

  return (
    <PantallaCuenta
      rol="conductor"
      perfil={{
        nombre: perfil.nombre,
        foto: perfil.foto,
        calificacion: perfil.calificacion,
        viajes: perfil.viajes,
        estado: perfil.estado,
        enLinea: perfil.enLinea,
      }}
      rutaEditarPerfil="/conductor/cuenta/informacion-personal"
      rutaConfiguracion="/conductor/cuenta/configuracion"
      grupos={GRUPOS_CONDUCTOR}
      extra={<TarjetaBilleteraConductor />}
    />
  );
}
