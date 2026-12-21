import { Expediente } from "@/src/dominio/expediente";
import { generarDossier } from "@/src/dossier/dossier";
import { leerExpediente, leerRegistro } from "@/src/web/almacen";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const registro = await leerRegistro(id).catch(() => undefined);
  if (!registro) return new Response("No encontramos esta investigación.", { status: 404 });
  const url = new URL(req.url);
  const datos = Expediente.desdeJSON(await leerExpediente(id)).datos;
  const html = generarDossier(datos, {
    dedicatoria: url.searchParams.get("dedicatoria")?.slice(0, 300) || undefined,
    ocultarVivos: url.searchParams.get("ocultarVivos") === "1",
  });
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
