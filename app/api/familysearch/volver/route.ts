import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { canjearCodigo } from "@/src/agente/familysearch";
import { guardarRegistro, leerRegistro } from "@/src/web/almacen";
import { configWeb, guardarSesion } from "@/src/web/familysearch-web";
import { estaEnCurso, lanzarInvestigacion } from "@/src/web/trabajos";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const config = configWeb(url.origin);
  const tarro = await cookies();
  const guardado = tarro.get("fs_inicio")?.value;
  tarro.delete({ name: "fs_inicio", path: "/api/familysearch" });
  if (!config || !guardado) return new Response("El inicio de sesión venció. Vuelve a intentarlo.", { status: 400 });
  const { state, verifier, id } = JSON.parse(guardado) as { state: string; verifier: string; id: string };
  const code = url.searchParams.get("code");
  if (!code || url.searchParams.get("state") !== state) {
    return NextResponse.redirect(new URL(`/i/${id}?familysearch=error`, url.origin));
  }
  const registro = await leerRegistro(id);
  if (!registro) return new Response("No encontramos esta investigación.", { status: 404 });
  const token = await canjearCodigo(config, code, verifier);
  await guardarSesion(id, token, config.entorno);
  if (!estaEnCurso(id)) {
    registro.estado = "investigando";
    await guardarRegistro(registro);
    lanzarInvestigacion(id, "La familia conectó su cuenta de FamilySearch: usa sus herramientas para cada antepasado.");
  }
  return NextResponse.redirect(new URL(`/i/${id}`, url.origin));
}
