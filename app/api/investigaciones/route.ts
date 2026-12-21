import { NextResponse } from "next/server";
import { expedienteDesdeDatosIniciales } from "@/src/dominio/entrada";
import { crearRegistro, investigacionesActivas } from "@/src/web/almacen";
import { datosDesdeFormulario, esquemaFormulario } from "@/src/web/formulario";
import { CONFIG, lanzarInvestigacion } from "@/src/web/trabajos";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "El servidor no tiene configurada la clave de la API." }, { status: 503 });
  }
  const cuerpo = await req.json().catch(() => null);
  const f = esquemaFormulario.safeParse(cuerpo);
  if (!f.success) return NextResponse.json({ error: [...new Set(f.error.issues.map((i) => i.message))].join("\n") }, { status: 400 });
  if ((await investigacionesActivas()) >= CONFIG.maxActivas) {
    return NextResponse.json({ error: "Hay muchas investigaciones en curso. Vuelve a intentarlo en unos minutos." }, { status: 503 });
  }
  const expediente = expedienteDesdeDatosIniciales(datosDesdeFormulario(f.data));
  const registro = await crearRegistro(expediente.aJSON());
  lanzarInvestigacion(registro.id, f.data.recuerdos ? `Recuerdos de la familia:\n${f.data.recuerdos}` : undefined);
  return NextResponse.json({ id: registro.id }, { status: 201 });
}
