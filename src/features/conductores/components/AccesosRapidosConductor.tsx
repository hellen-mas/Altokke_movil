import { useTemaConductor } from "@/features/conductores/theme/temaConductor";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { crearEstilos } from "../screens/inicio.styles";

export function AccesosRapidosConductor() {
  const { c, estilos: styles } = useTemaConductor(crearEstilos);

  return (
    <>
      <View style={styles.seccionEncabezado}>
        <Text style={styles.seccionTitulo}>Accesos rápidos</Text>
      </View>

      <View style={styles.accesos}>
        <Pressable
          style={styles.accesoItem}
          onPress={() => router.push("/conductor/billetera")}
          accessibilityRole="button"
        >
          <View
            style={[
              styles.accesoIcono,
              { backgroundColor: c.primarioSuave },
            ]}
          >
            <Ionicons name="wallet-outline" size={21} color={c.primario} />
          </View>
          <Text style={styles.accesoTexto}>Billetera</Text>
        </Pressable>

        <Pressable
          style={styles.accesoItem}
          onPress={() => router.push("/conductor/solicitudes")}
          accessibilityRole="button"
        >
          <View
            style={[
              styles.accesoIcono,
              { backgroundColor: c.primarioSuave },
            ]}
          >
            <Ionicons name="receipt-outline" size={21} color={c.primario} />
          </View>
          <Text style={styles.accesoTexto}>Solicitudes</Text>
        </Pressable>

        <Pressable
          style={styles.accesoItem}
          onPress={() => router.push({ pathname: "/conductor/cuenta/vehiculo", params: { origen: "inicio" } }, { withAnchor: true })}
          accessibilityRole="button"
        >
          <View
            style={[styles.accesoIcono, { backgroundColor: c.primarioSuave }]}
          >
            <Ionicons name="car-outline" size={21} color={c.primario} />
          </View>
          <Text style={styles.accesoTexto}>Vehículo</Text>
        </Pressable>

        <Pressable
          style={styles.accesoItem}
          onPress={() => router.navigate("/conductor/cuenta")}
          accessibilityRole="button"
        >
          <View
            style={[
              styles.accesoIcono,
              { backgroundColor: c.primarioSuave },
            ]}
          >
            <Ionicons name="person-outline" size={21} color={c.primario} />
          </View>
          <Text style={styles.accesoTexto}>Cuenta</Text>
        </Pressable>
      </View>
    </>
  );
}
