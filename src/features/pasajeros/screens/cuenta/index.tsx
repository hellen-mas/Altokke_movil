import { ActivityIndicator, Text, View } from "react-native";
import { router } from "expo-router";
import { BotonPrincipal } from "@/shared/components/ui/BotonPrincipal";
import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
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
  const { perfil, estadoPerfil, recargar } = usePerfilPasajero();
  const { colores } = useAltokkeTheme();
  if (!perfil || perfil.calificacion === null || perfil.viajesCount === null) {
    return (
      <View style={{ flex: 1, justifyContent: "center", gap: 12, padding: 24, backgroundColor: colores.fondo }}>
        {estadoPerfil === "cargando" ? <ActivityIndicator color={colores.primario} /> : (
          <>
            <Text style={{ color: colores.texto }}>{estadoPerfil === "error" ? "No pudimos cargar tu perfil."
              : estadoPerfil === "ausente" ? "Tu perfil de pasajero todavía no está disponible." : "Faltan datos del resumen de tu cuenta."}</Text>
            <BotonPrincipal titulo="Reintentar" onPress={() => void recargar()} />
            <BotonPrincipal titulo="Configuración" onPress={() => router.push("/cuenta/configuracion")} />
          </>
        )}
      </View>
    );
  }

  return (
    <PantallaCuenta
      rol="pasajero"
      perfil={{
        nombre: perfil.nombreCompleto,
        foto: perfil?.fotoUrl || null,
        calificacion: perfil.calificacion,
        viajes: perfil.viajesCount,
      }}
      rutaEditarPerfil="/cuenta/informacion-personal"
      rutaConfiguracion="/cuenta/configuracion"
      grupos={GRUPOS_PASAJERO}
      extra={estadoPerfil === "error" ? (
        <Text accessibilityRole="button" style={{ color: colores.error }} onPress={() => void recargar()}>
          Mostramos tus últimos datos. Reintentar consulta
        </Text>
      ) : undefined}
    />
  );
}
