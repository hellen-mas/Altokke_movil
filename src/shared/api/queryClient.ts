import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      retry: (intentos, error) => {
        if (intentos >= 2) return false;
        const fallo = error as { status?: number | string; code?: string; message?: string } | null;
        const status = Number(fallo?.status);
        const code = fallo?.code;
        if (code === "PGRST116") return false;
        if (status >= 400) return status === 408 || status === 429 || status >= 500;
        if (typeof code === "string" && /^08/.test(code)) return true;
        const mensaje = typeof error === "string" ? error : fallo?.message ?? "";
        return /network request failed|failed to fetch|load failed|timeout|timed out/i.test(mensaje);
      },
    },
    mutations: {
      retry: 0,
    },
  },
});
