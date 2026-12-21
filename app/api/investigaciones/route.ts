import { NextResponse } from "next/server";
import { expedienteDesdeDatosIniciales } from "@/src/dominio/entrada";
import { crearRegistro, investigacionesActivas } from "@/src/web/almacen";
import { datosDesdeFormulario, esquemaFormulario } from "@/src/web/formulario";
import { CONFIG, lanzar } from "@/src/web/trabajos";
import { timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "El servidor no tiene configurada la clave de la API." }, { status: 503 });
  }
  const cuerpo = await req.json().catch(() => null);
  const f = esquemaFormulario.safeParse(cuerpo);
  if (!f.success) return NextResponse.json({ error: [...new Set(f.error.issues.map((i) => i.message))].join("\n") }, { status: 400 });
  const codigo = process.env.ORIGINARIO_CODIGO_ACCESO;
  if (codigo && !iguales(codigo, f.data.codigoAcceso ?? "")) {
    return NextResponse.json({ error: "El código de acceso no es correcto." }, { status: 403 });
  }
  if ((await investigacionesActivas()) >= CONFIG.maxActivas) {
    return NextResponse.json({ error: "Hay muchas investigaciones en curso. Vuelve a intentarlo en unos minutos." }, { status: 503 });
  }
  const expediente = expedienteDesdeDatosIniciales(datosDesdeFormulario(f.data));
  const registro = await crearRegistro(expediente.aJSON());
  try {
    await lanzar(registro, { tipo: "inicial", nota: f.data.recuerdos ? `Recuerdos de la familia:\n${f.data.recuerdos}` : undefined }, new URL(req.url).origin);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 503 });
  }
  return NextResponse.json({ id: registro.id }, { status: 201 });
}

function iguales(a: string, b: string): boolean {
  const x = Buffer.from(a.trim().toLowerCase());
  const y = Buffer.from(b.trim().toLowerCase());
  return x.length === y.length && timingSafeEqual(x, y);
}
