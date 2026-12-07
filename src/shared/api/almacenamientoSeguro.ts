import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

const memory = new Map<string, string>();
const isWeb = Platform.OS === "web";
const isSSR = isWeb && typeof window === "undefined";

function normalizarClave(clave: string): string {
  // SecureStore en Android e iOS restringe claves a caracteres alfanuméricos, '.', '-' y '_'
  return clave.replace(/[^a-zA-Z0-9._-]/g, "_");
}

/**
 * Almacenamiento seguro de tokens y credenciales de sesión.
 * Utiliza Keychain en iOS y Android Keystore mediante expo-secure-store en dispositivos móviles,
 * con fallback a AsyncStorage para entornos Web de desarrollo.
 */
class AlmacenamientoSeguro {
  async getItem(clave: string): Promise<string | null> {
    if (isSSR) {
      return memory.get(clave) ?? null;
    }
    if (isWeb) {
      return await AsyncStorage.getItem(clave);
    }
    const valor = await SecureStore.getItemAsync(normalizarClave(clave));
    if (valor !== null) return valor;

    const legado = await AsyncStorage.getItem(clave);
    if (legado !== null) {
      await this.setItem(clave, legado);
    }
    return legado;
  }

  async setItem(clave: string, valor: string): Promise<void> {
    if (isSSR) {
      memory.set(clave, valor);
      return;
    }
    if (isWeb) {
      await AsyncStorage.setItem(clave, valor);
      return;
    }
    await SecureStore.setItemAsync(normalizarClave(clave), valor, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED,
    });
    await AsyncStorage.removeItem(clave).catch(() => {});
  }

  async removeItem(clave: string): Promise<void> {
    if (isSSR) {
      memory.delete(clave);
      return;
    }
    if (isWeb) {
      await AsyncStorage.removeItem(clave);
      return;
    }
    if (isWeb) {
      await AsyncStorage.removeItem(clave);
      return;
    }
    await Promise.all([
      AsyncStorage.removeItem(clave),
      SecureStore.deleteItemAsync(normalizarClave(clave)),
    ]);
  }
}

export const almacenamientoSeguro = new AlmacenamientoSeguro();
