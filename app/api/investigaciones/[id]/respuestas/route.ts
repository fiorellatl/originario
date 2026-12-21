import { NextResponse } from "next/server";
import { Expediente } from "@/src/dominio/expediente";
import { nombreCompleto } from "@/src/dominio/expediente";
import { guardarRegistro, leerExpediente, leerRegistro, sigueActiva } from "@/src/web/almacen";
import { lanzar } from "@/src/web/trabajos";

export const runtime = "nodejs";

/**
 * Respuestas de la familia sobre el árbol ("sí, es correcto" / "no es así").
 * Se guardan al momento; la búsqueda nueva solo corre cuando la familia lo pide,
 * para juntar varias respuestas en una sola vuelta.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const registro = await leerRegistro(id).catch(() => undefined);
  if (!registro) return NextResponse.json({ error: "No encontramos esta investigación." }, { status: 404 });
  const cuerpo = (await req.json().catch(() => ({}))) as { personaId?: string; valor?: string; nota?: string; accion?: string };
  const datos = Expediente.desdeJSON(await leerExpediente(id)).datos;
  registro.respuestas ??= [];

  if (cuerpo.accion === "buscar") {
    const nuevas = registro.respuestas.filter((r) => !r.enviada);
    if (!nuevas.length) return NextResponse.json({ error: "No hay respuestas nuevas para buscar." }, { status: 400 });
    if (sigueActiva(registro) && registro.turno) {
      return NextResponse.json({ error: "Ya hay una búsqueda en curso. Cuando termine, seguimos con tus respuestas." }, { status: 409 });
    }
    const lineas = nuevas.map((r) => {
      const p = datos.personas.find((x) => x.id === r.personaId);
      const nombre = p ? `${nombreCompleto(p)} (${p.id})` : r.personaId;
      const extra = r.nota ? ` Comentario: "${r.nota}".` : "";
      return r.valor === "si"
        ? `- La familia reconoce a ${nombre} como su antepasado y confirma el vínculo que muestra el árbol.${extra}`
        : `- La familia dice que ${nombre} NO es su antepasado o que el vínculo que muestra el árbol está mal.${extra} Revisa esa relación: si solo se apoyaba en pistas, márcala CONTRADICHO o reemplázala, y busca a la persona correcta.`;
    });
    const nota = `Respuestas de la familia al revisar el árbol. Son testimonio familiar: no confirman por sí solas, pero orientan la búsqueda.\n${lineas.join("\n")}`;
    for (const r of nuevas) r.enviada = true;
    try {
      await lanzar(registro, { tipo: "documentos", documentos: [], nota }, new URL(req.url).origin);
    } catch (err) {
      for (const r of nuevas) r.enviada = false;
      await guardarRegistro(registro);
      return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  }

  const persona = datos.personas.find((p) => p.id === cuerpo.personaId);
  if (!persona) return NextResponse.json({ error: "No encontramos a esa persona en el árbol." }, { status: 400 });
  if (cuerpo.valor !== "si" && cuerpo.valor !== "no" && cuerpo.valor !== "borrar") {
    return NextResponse.json({ error: "Respuesta no válida." }, { status: 400 });
  }
  registro.respuestas = registro.respuestas.filter((r) => r.personaId !== persona.id || r.enviada);
  if (cuerpo.valor !== "borrar") {
    registro.respuestas = registro.respuestas.filter((r) => r.personaId !== persona.id);
    registro.respuestas.push({
      personaId: persona.id,
      valor: cuerpo.valor,
      nota: cuerpo.nota?.trim().slice(0, 500) || undefined,
      t: new Date().toISOString(),
    });
  }
  await guardarRegistro(registro);
  return NextResponse.json({ ok: true });
}
