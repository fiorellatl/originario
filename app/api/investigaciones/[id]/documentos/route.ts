import { NextResponse } from "next/server";
import { enNetlify, guardarDocumento, leerRegistro, sigueActiva } from "@/src/web/almacen";
import { lanzar } from "@/src/web/trabajos";

export const runtime = "nodejs";

const TIPOS = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]);
const EXT: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "application/pdf": ".pdf" };

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const registro = await leerRegistro(id).catch(() => undefined);
  if (!registro) return NextResponse.json({ error: "No encontramos esta investigación." }, { status: 404 });
  if (registro.documentos.length >= 20) return NextResponse.json({ error: "Ya se subieron 20 documentos a esta investigación." }, { status: 400 });

  if (sigueActiva(registro) && registro.turno) {
    return NextResponse.json({ error: "La investigación todavía está en curso. Espera a que termine para subir documentos." }, { status: 409 });
  }
  // En Netlify cada envío puede pesar hasta ~4,5 MB en total.
  const maxTotal = enNetlify() ? 4 * 1024 * 1024 : Infinity;
  if (Number(req.headers.get("content-length") ?? 0) > maxTotal + 64 * 1024) {
    return NextResponse.json({ error: "Los archivos pesan demasiado juntos (máximo 4 MB por envío). Súbelos de uno en uno o reduce las fotos." }, { status: 413 });
  }
  const form = await req.formData();
  const archivos = form.getAll("archivo").filter((x): x is File => x instanceof File).slice(0, 5);
  const nota = String(form.get("nota") ?? "").slice(0, 2000) || undefined;
  if (archivos.length === 0) return NextResponse.json({ error: "Elige al menos una foto o PDF." }, { status: 400 });

  const nombres: string[] = [];
  for (const a of archivos) {
    if (!TIPOS.has(a.type)) return NextResponse.json({ error: `"${a.name}": usa JPG, PNG, WEBP, GIF o PDF.` }, { status: 400 });
    const max = enNetlify() ? 4 : a.type === "application/pdf" ? 30 : 5;
    if (a.size > max * 1024 * 1024) return NextResponse.json({ error: `"${a.name}" pesa más de ${max} MB.` }, { status: 400 });
    const nombre = a.name.toLowerCase().endsWith(EXT[a.type]!) ? a.name : `${a.name}${EXT[a.type]}`;
    nombres.push(await guardarDocumento(id, nombre, Buffer.from(await a.arrayBuffer())));
  }
  registro.documentos.push(...nombres);
  try {
    await lanzar(
      registro,
      { tipo: "documentos", documentos: nombres, nota: nota ? `Nota de la familia sobre estos documentos: ${nota}` : undefined },
      new URL(req.url).origin,
    );
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
