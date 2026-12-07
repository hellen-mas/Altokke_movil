import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { useTemaConductor, type ColoresConductor } from "@/features/conductores/theme/temaConductor";
import { AvatarPerfil } from "@/shared/components/ui/AvatarPerfil";
import { FilaOpcionMenu } from "@/shared/components/ui/FilaOpcionMenu";
import { formatearSoles } from "@/shared/utils/formato";
import { usePerfilConductor } from "@/features/conductores/hooks/use-perfil-conductor";
import { AvisoPerfil } from "@/features/conductores/components/AvisoPerfil";
import { BotonCerrarSesion, type GrupoOpcionesCuenta } from "@/shared/components/cuenta";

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
  const { perfil, disponible } = usePerfilConductor();

  const { c, estilos: styles } = useTemaConductor(crearEstilos);

  return (
    <View style={styles.pantalla}>
      <CabeceraConductor titulo="Mi cuenta" compacta />
      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <Pressable accessibilityRole="button" onPress={() => router.push("/conductor/cuenta/informacion-personal")} style={styles.perfil}>
          <AvatarPerfil nombre={perfil.nombre} uri={perfil.foto} tamano={54} />
          <View style={styles.descripcion}>
            <Text style={styles.nombre} numberOfLines={2}>{perfil.nombre}</Text>
            <Text style={styles.detalle}>
              {disponible ? `${perfil.estado} · ${perfil.viajes ?? "—"} viajes` : "Datos no disponibles"}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
        </Pressable>

        <AvisoPerfil />

        <FilaOpcionMenu icono="wallet-outline" titulo="Billetera" descripcion={perfil.saldoBilletera === null ? "Saldo no disponible" : formatearSoles(perfil.saldoBilletera)}
          onPress={() => router.push("/conductor/billetera")} ultimo />

        {GRUPOS_CONDUCTOR.map((grupo) => (
          <View key={grupo.titulo} style={styles.grupo}>
            <Text style={styles.tituloGrupo}>{grupo.titulo}</Text>
            {grupo.opciones.map((opcion) => (
              <FilaOpcionMenu key={opcion.titulo} icono={opcion.icono} titulo={opcion.titulo}
                onPress={() => router.push(opcion.ruta)} ultimo />
            ))}
          </View>
        ))}
        <BotonCerrarSesion />
      </ScrollView>
    </View>
  );
}

const crearEstilos = (c: ColoresConductor) => StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: c.fondo },
  contenido: { paddingHorizontal: 18, paddingBottom: 32, gap: 16 },
  perfil: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 16 },
  descripcion: { flex: 1, gap: 3 },
  nombre: { fontSize: 21, fontWeight: "700", color: c.texto },
  detalle: { fontSize: 13, color: c.textoSec },
  grupo: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.borde },
  tituloGrupo: { fontSize: 14, fontWeight: "700", color: c.texto, marginBottom: 4 },
});
