import Asistente from "../componentes/Asistente";

export const dynamic = "force-dynamic";

export const metadata = { title: "Empezar · Originario" };

// Pattern 3 — Form (por pasos).
export default function Empezar() {
  return <Asistente pideCodigo={Boolean(process.env.ORIGINARIO_CODIGO_ACCESO)} />;
}
