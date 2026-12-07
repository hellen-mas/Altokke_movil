import { useEffect } from "react";
import { useRegistroPasajero } from "@/features/pasajeros/store/registroPasajeroStore";
import { Stack } from "expo-router";

export default function RegistroPasajeroLayout() {
  useEffect(() => () => useRegistroPasajero.getState().clearRegistro(), []);
  return (
    <Stack screenOptions={{ headerShown: false }}/>
  );
}
