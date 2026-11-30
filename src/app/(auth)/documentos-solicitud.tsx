import { Redirect } from "expo-router";
import { useAuth } from "@/features/autenticacion/hooks/useAuth";
import DocumentosConductor from "@/features/conductores/screens/cuenta/documentos";

export default function DocumentosSolicitud() {
  const { isLoading, userId, userRole } = useAuth();
  if (isLoading) return null;
  if (!userId || userRole !== "conductor") return <Redirect href="/login" />;
  return <DocumentosConductor />;
}
