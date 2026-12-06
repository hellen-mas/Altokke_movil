import { useAltokkeTheme } from "@/shared/theme/useAltokkeTheme";
import BottomSheet, { BottomSheetFooter } from "@gorhom/bottom-sheet";
import type { ReactNode, Ref } from "react";
import { useEffect, useMemo, useState } from "react";
import { Dimensions, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Alturas del panel (fracción de la pantalla): baja al abrir, alta al expandir.
const POSICION_BAJA = 0.6;
const POSICION_ALTA = 0.75;

// Espacio que ocupa el botón fijo del pie (botón + relleno + margen inferior del celular).
export const ALTO_PIE_PANEL = 120;

// Estimación inicial de la parte de la lista escondida bajo la pantalla con el panel en la
// posición baja. Se usa solo hasta que el panel mide la zona real y avisa el valor exacto.
export const ESPACIO_OCULTO_PANEL = Math.round(
  Dimensions.get("window").height * (POSICION_ALTA - POSICION_BAJA)
);

interface Props {
  children: ReactNode;
  footer?: ReactNode;
  referencia?: Ref<BottomSheet>;
  posicionInicial?: number;
  posiciones?: (string | number)[];
  alCambiarPosicion?: (indice: number) => void;
  // Avisa cuántos píxeles tapa el panel; el mapa lo usa como margen inferior
  // para centrarse en la parte visible.
  alCambiarAlturaPanel?: (alturaPx: number) => void;
  // Avisa cuánta parte de la lista queda escondida bajo la pantalla en la posición
  // actual: en la baja hay que dejar ese espacio extra al final; en la alta es 0.
  alCambiarEspacioOculto?: (espacioPx: number) => void;
}

export function PanelDeslizableViaje({
  children,
  footer,
  referencia,
  posicionInicial = 0,
  posiciones,
  alCambiarPosicion,
  alCambiarAlturaPanel,
  alCambiarEspacioOculto,
}: Props) {
  const { colores } = useAltokkeTheme();
  const insets = useSafeAreaInsets();
  // Solo dos alturas: 0 = baja (arranque, deja ver el mapa) y 1 = alta (expandido).
  const posicionesBase = useMemo(
    () => [`${Math.round(POSICION_BAJA * 100)}%`, `${Math.round(POSICION_ALTA * 100)}%`],
    []
  );

  // El porcentaje del panel se mide sobre la zona donde está (debajo de la cabecera),
  // no sobre toda la pantalla. Por eso se mide esa zona en vez de usar Dimensions.
  const [altoZona, setAltoZona] = useState(0);
  const [indice, setIndice] = useState(posicionInicial);

  const puntos = posiciones ?? posicionesBase;
  useEffect(() => {
    if (altoZona === 0) return;
    const alturas = puntos.map((punto) =>
      typeof punto === "number" ? punto : (parseFloat(punto) / 100) * altoZona
    );
    const altura = alturas[indice] ?? alturas[0] ?? 0;
    alCambiarAlturaPanel?.(Math.round(altura));
    alCambiarEspacioOculto?.(Math.round(Math.max(0, ...alturas) - altura));
  }, [altoZona, indice, puntos, alCambiarAlturaPanel, alCambiarEspacioOculto]);

  return (
    <>
      {/* Capa invisible que solo sirve para medir la zona del mapa. */}
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        onLayout={(evento) => setAltoZona(evento.nativeEvent.layout.height)}
      />
      <BottomSheet
        ref={referencia}
        index={posicionInicial}
        snapPoints={puntos}
        enableDynamicSizing={false}
        enablePanDownToClose={false}
        enableHandlePanningGesture
        enableContentPanningGesture={false}
        keyboardBehavior="interactive"
        keyboardBlurBehavior="restore"
        android_keyboardInputMode="adjustResize"
        // onAnimate avisa al empezar a moverse, así el mapa se reacomoda sin esperar.
        onAnimate={(_desde, hacia) => {
          if (hacia >= 0) setIndice(hacia);
        }}
        onChange={(nuevoIndice) => {
          if (nuevoIndice >= 0) setIndice(nuevoIndice);
          alCambiarPosicion?.(nuevoIndice);
        }}
        backgroundStyle={{
          backgroundColor: colores.superficie,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
        }}
        handleIndicatorStyle={{
          width: 40,
          height: 5,
          backgroundColor: colores.linea,
        }}
        handleStyle={{ paddingTop: 10, paddingBottom: 12 }}
        footerComponent={
          footer
            ? (props) => (
                // El pie va pegado al borde inferior y el espacio de la barra del
                // celular queda DENTRO de su fondo; así nada de la lista se ve debajo.
                <BottomSheetFooter {...props} bottomInset={0}>
                  <View
                    style={{
                      backgroundColor: colores.superficie,
                      paddingBottom: Math.max(insets.bottom, 8),
                    }}
                  >
                    {footer}
                  </View>
                </BottomSheetFooter>
              )
            : undefined
        }
      >
        {children}
      </BottomSheet>
    </>
  );
}
