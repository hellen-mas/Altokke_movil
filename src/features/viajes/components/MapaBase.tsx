import { useState } from "react";
import type { MapaBaseProps } from "@/features/viajes/types/tiposMapa";
import { MapaGoogle } from "./MapaGoogle";
import { MapaMapLibre } from "./MapaMapLibre";

export function MapaBase(props: MapaBaseProps) {
  const [falloNativo, setFalloNativo] = useState(false);

  if (falloNativo) {
    return <MapaMapLibre {...props} />;
  }

  return (
    <MapaGoogle
      {...props}
      onError={() => {
        console.warn("Fallo detectado en mapa nativo: activando fallback vectorial MapLibre.");
        setFalloNativo(true);
        props.onError?.();
      }}
    />
  );
}
