import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import { AvatarPerfil } from "@/shared/components/ui/AvatarPerfil";
import { useSubirAvatar } from "@/shared/hooks/useSubirAvatar";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { DatoPersonal } from "@/features/conductores/components/DatoPersonal";
import { usePerfilConductor } from "@/features/conductores/hooks/use-perfil-conductor";
import { AvisoPerfil } from "@/features/conductores/components/AvisoPerfil";
import { AvisoInformativo } from "@/shared/components/ui";
import { useTemaConductor, type ColoresConductor } from "@/features/conductores/theme/temaConductor";

export default function InformacionPersonalConductor() {
  const { estilos: styles } = useTemaConductor(crearEstilos);
  const { perfil, disponible, recargar } = usePerfilConductor();
  // "No registrado" = se consultó y no existe; "No disponible" = no se pudo consultar
  const falta = disponible ? "No registrado" : "No disponible";
  const { userId } = useAuth();
  const { subiendo, cambiarFoto } = useSubirAvatar({
    userId,
    onExito: async () => { await recargar(); },
  });

  const solicitarActualizacion = () => {
    router.push("/conductor/cuenta/centro-ayuda");
  };

  const campos = [
    { icono: "person" as const, titulo: "Nombre completo", valor: perfil.nombre, editable: false },
    { icono: "card" as const, titulo: "DNI", valor: perfil.dni || falta, editable: false },
    { icono: "call" as const, titulo: "Teléfono", valor: perfil.telefono || falta, editable: false },
    { icono: "mail" as const, titulo: "Correo electrónico", valor: perfil.correo || falta, editable: false },
    { icono: "calendar" as const, titulo: "Fecha de nacimiento", valor: perfil.fechaNacimiento || falta, editable: false },
    { icono: "people" as const, titulo: "Contacto de emergencia", valor: falta, editable: false },
  ];

  return (
    <View style={styles.container}>
      <CabeceraConductor titulo="Información personal" mostrarAtras compacta />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.perfil}>
          <AvatarPerfil nombre={perfil.nombre} uri={perfil.foto} tamano={76} />
          <Text style={styles.nombre}>{perfil.nombre}</Text>
          <Pressable accessibilityRole="button" disabled={subiendo} onPress={cambiarFoto}>
            <Text style={styles.enlace}>{subiendo ? "Guardando foto…" : "Cambiar foto de perfil"}</Text>
          </Pressable>
        </View>

        <AvisoPerfil />

        <View style={styles.cardDatos}>
          {campos.map((c) => (
            <DatoPersonal
              key={c.titulo}
              icono={c.icono}
              titulo={c.titulo}
              valor={c.valor}
              editable={false}
            />
          ))}
        </View>

        <Pressable
          style={({ pressed }) => [styles.botonEditar, pressed && { opacity: 0.85 }]}
          onPress={solicitarActualizacion}
        >
          <Ionicons name="help-buoy-outline" size={18} color="#FFFFFF" />
          <Text style={styles.botonTexto}>Solicitar actualización a soporte</Text>
        </Pressable>

        <AvisoInformativo
          icono="shield-checkmark-outline"
          texto="Por seguridad y validación de antecedentes, la actualización de datos de identidad es verificada por el equipo de soporte de Altokke."
          variante="claro"
        />
      </ScrollView>
    </View>
  );
}

const crearEstilos = (c: ColoresConductor) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.fondo,
  },
  scroll: {
    padding: 18,
    gap: 16,
    paddingBottom: 40,
  },
  perfil: { alignItems: "center", gap: 8, paddingVertical: 10 },
  nombre: { fontSize: 20, fontWeight: "700", color: c.texto },
  enlace: { color: c.primario, fontWeight: "700", paddingVertical: 8 },
  cardDatos: { gap: 4 },
  botonEditar: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.primario,
    borderRadius: 14,
    gap: 8,
  },
  botonTexto: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
