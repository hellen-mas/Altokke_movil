import { Ionicons } from "@expo/vector-icons";
import { useCallback } from "react";
import { TabActions } from "@react-navigation/native";
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { CabeceraConductor } from "@/features/conductores/components/CabeceraConductor";
import { DatoPersonal } from "@/features/conductores/components/DatoPersonal";
import { usePerfilConductor } from "@/features/conductores/hooks/use-perfil-conductor";
import { AvisoPerfil } from "@/features/conductores/components/AvisoPerfil";
import { AvisoInformativo } from "@/shared/components/ui";
import { useTemaConductor, type ColoresConductor } from "@/features/conductores/theme/temaConductor";

export default function VehiculoConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);
  const { perfil, disponible } = usePerfilConductor();
  const vehiculo = perfil.vehiculo;
  const falta = disponible ? "No registrado" : "No disponible";
  const { origen } = useLocalSearchParams<{ origen?: string }>();
  const navigation = useNavigation();
  const volverAlInicio = useCallback(() => {
    const tabs = navigation.getParent();
    if (origen !== "inicio" || !tabs) return false;
    tabs.dispatch(TabActions.jumpTo("inicio"));
    return true;
  }, [navigation, origen]);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", volverAlInicio);
    return () => subscription.remove();
  }, [volverAlInicio]));

  const solicitarActualizacionVehiculo = () => {
    router.push("/conductor/cuenta/centro-ayuda");
  };

  const campos = [
    { clave: "marca", icono: "business-outline" as const, titulo: "Marca", valor: vehiculo?.marca || falta },
    { clave: "modelo", icono: "settings-outline" as const, titulo: "Modelo", valor: vehiculo?.modelo || falta },
    { clave: "anio", icono: "calendar-outline" as const, titulo: "Año", valor: vehiculo?.anio ? String(vehiculo.anio) : falta },
    { clave: "color", icono: "color-palette-outline" as const, titulo: "Color", valor: vehiculo?.color || falta },
    { clave: "tipo", icono: "car-outline" as const, titulo: "Tipo", valor: vehiculo ? "Mototaxi" : falta },
    { clave: "capacidad", icono: "people-outline" as const, titulo: "Capacidad", valor: vehiculo?.capacidad ? `${vehiculo.capacidad} pasajeros` : falta },
  ];

  return (
    <View style={styles.container}>
      <CabeceraConductor titulo="Mi vehículo" mostrarAtras compacta onAtras={() => { if (!volverAlInicio()) router.back(); }} />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <AvisoPerfil />

        <View style={styles.vehiculoCard}>
          <View style={styles.iconoBox}>
            <Ionicons name="car-outline" size={32} color={c.primario} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.nombreVehiculo}>
              {vehiculo ? `${vehiculo.marca} ${vehiculo.modelo}` : disponible ? "Sin vehículo registrado" : "Vehículo no disponible"}
            </Text>
            <Text style={styles.placaVehiculo}>{vehiculo?.placa || "Sin placa para mostrar"}</Text>
          </View>
        </View>

        <View style={styles.cardDatos}>
          {campos.map((c) => (
            <DatoPersonal
              key={c.clave}
              icono={c.icono}
              titulo={c.titulo}
              valor={c.valor}
              editable={false}
            />
          ))}
        </View>

        <Pressable style={styles.documentos} onPress={() => router.push("/conductor/cuenta/documentos")}>
          <Ionicons name="document-text-outline" size={20} color={c.primario} />
          <View style={{ flex: 1 }}>
            <Text style={styles.nombreVehiculo}>Documentación y SOAT</Text>
            <Text style={styles.placaVehiculo}>SOAT · {perfil.documentos.soat ?? falta}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.botonEditar, pressed && { opacity: 0.85 }]}
          onPress={solicitarActualizacionVehiculo}
        >
          <Ionicons name="help-buoy-outline" size={18} color="#FFFFFF" />
          <Text style={styles.botonTexto}>Solicitar cambio de vehículo a soporte</Text>
        </Pressable>

        <AvisoInformativo
          icono="information-circle-outline"
          titulo="Importante"
          texto="Cualquier modificación estructural en el vehículo requiere validación física en la central de Altokke."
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
  vehiculoCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.primarioSuave,
    borderRadius: 12,
    padding: 16,
    gap: 14,
  },
  iconoBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.primarioSuave,
    alignItems: "center",
    justifyContent: "center",
  },
  nombreVehiculo: {
    fontSize: 18,
    fontWeight: "700",
    color: c.texto,
  },
  placaVehiculo: {
    fontSize: 14,
    fontWeight: "600",
    color: c.textoSec,
  },
  cardDatos: { gap: 4 },
  documentos: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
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
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
