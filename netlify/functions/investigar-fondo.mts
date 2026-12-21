import { correrTurno, type Pedido } from "../../src/web/trabajos.js";

/**
 * Función de fondo de Netlify: corre una investigación (hasta 15 minutos).
 * Solo actúa si recibe el turno vigente que dejó la web en el registro.
 */
export default async (req: Request) => {
  const cuerpo = (await req.json().catch(() => null)) as { id?: string; turno?: string; pedido?: Pedido } | null;
  if (!cuerpo?.id || !cuerpo.turno || !cuerpo.pedido) return;
  const p = cuerpo.pedido;
  const pedido: Pedido = {
    tipo: p.tipo === "documentos" ? "documentos" : "inicial",
    nota: typeof p.nota === "string" ? p.nota.slice(0, 6000) : undefined,
    documentos: Array.isArray(p.documentos) ? p.documentos.filter((x): x is string => typeof x === "string").slice(0, 5) : undefined,
  };
  await correrTurno(cuerpo.id, cuerpo.turno, pedido);
};

export const config = { background: true };
