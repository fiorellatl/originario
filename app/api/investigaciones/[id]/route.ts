import { NextResponse } from "next/server";
import { Expediente } from "@/src/dominio/expediente";
import { leerExpediente, leerRegistro } from "@/src/web/almacen";
import { armarVista } from "@/src/web/vista";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const registro = await leerRegistro(id).catch(() => undefined);
  if (!registro) return NextResponse.json({ error: "No encontramos esta investigación." }, { status: 404 });
  const datos = Expediente.desdeJSON(await leerExpediente(id)).datos;
  return NextResponse.json(armarVista(registro, datos));
}
