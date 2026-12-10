import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, SectionList, StyleSheet, Text, View } from "react-native";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { useTemaConductor, type ColoresConductor } from "@/features/conductores/theme/temaConductor";
import { AvatarPerfil } from "@/shared/components/ui/AvatarPerfil";
import { FilaOpcionMenu } from "@/shared/components/ui/FilaOpcionMenu";
import { formatearSoles } from "@/shared/utils/formato";
import { usePerfilConductor } from "@/features/conductores/hooks/use-perfil-conductor";
import { AvisoPerfil } from "@/features/conductores/components/AvisoPerfil";
import { BotonCerrarSesion, type OpcionCuenta } from "@/shared/components/cuenta";

const GRUPOS_CONDUCTOR = [
  {
    titulo: "Cuenta y seguridad",
    data: [
      { titulo: "Información personal", icono: "person-outline", ruta: "/conductor/cuenta/informacion-personal" },
      { titulo: "Vehículo", icono: "car-outline", ruta: "/conductor/cuenta/vehiculo" },
      { titulo: "Documentos", icono: "document-text-outline", ruta: "/conductor/cuenta/documentos" },
      { titulo: "Seguridad", icono: "shield-checkmark-outline", ruta: "/conductor/cuenta/seguridad" },
    ],
  },
  {
    titulo: "Actividad y soporte",
    data: [
      { titulo: "Historial", icono: "time-outline", ruta: "/conductor/cuenta/historial" },
      { titulo: "Configuración", icono: "settings-outline", ruta: "/conductor/cuenta/configuracion" },
      { titulo: "Centro de ayuda", icono: "help-circle-outline", ruta: "/conductor/cuenta/centro-ayuda" },
    ],
  },
] satisfies { titulo: string; data: OpcionCuenta[] }[];

export default function CuentaConductor() {
  const { perfil, disponible } = usePerfilConductor();

  const { c, estilos: styles } = useTemaConductor(crearEstilos);

  return (
    <View style={styles.pantalla}>
      <CabeceraConductor titulo="Mi cuenta" compacta />
      <SectionList
        sections={GRUPOS_CONDUCTOR}
        keyExtractor={(opcion) => opcion.titulo}
        renderItem={({ item }) => (
          <FilaOpcionMenu icono={item.icono} titulo={item.titulo}
            onPress={() => router.push(item.ruta)} ultimo />
        )}
        renderSectionHeader={({ section }) => (
          <View style={styles.grupo}>
            <Text style={styles.tituloGrupo}>{section.titulo}</Text>
          </View>
        )}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.contenido}
        ListHeaderComponent={(
          <View style={styles.encabezado}>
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

            <FilaOpcionMenu
              icono="wallet-outline"
              titulo="Billetera"
              descripcion={perfil.saldoBilletera === null ? "Saldo no disponible" : formatearSoles(perfil.saldoBilletera)}
              onPress={() => router.push("/conductor/billetera")}
              ultimo
            />
          </View>
        )}
        ListFooterComponent={<BotonCerrarSesion />}
        ListFooterComponentStyle={styles.pie}
      />
    </View>
  );
}

const crearEstilos = (c: ColoresConductor) => StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: c.fondo },
  contenido: { paddingHorizontal: 18, paddingBottom: 32 },
  encabezado: { gap: 16 },
  perfil: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 16 },
  descripcion: { flex: 1, gap: 3 },
  nombre: { fontSize: 21, fontWeight: "700", color: c.texto },
  detalle: { fontSize: 13, color: c.textoSec },
  grupo: { marginTop: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.borde },
  tituloGrupo: { fontSize: 14, fontWeight: "700", color: c.texto, marginBottom: 4 },
  pie: { marginTop: 16 },
});
