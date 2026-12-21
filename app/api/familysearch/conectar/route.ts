import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { urlInicioSesion } from "@/src/agente/familysearch";
import { leerRegistro } from "@/src/web/almacen";
import { configWeb } from "@/src/web/familysearch-web";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("i") ?? "";
  const config = configWeb(url.origin);
  if (!config) return new Response("FamilySearch todavía no está disponible.", { status: 503 });
  if (!(await leerRegistro(id).catch(() => undefined))) return new Response("No encontramos esta investigación.", { status: 404 });
  const inicio = urlInicioSesion(config);
  (await cookies()).set("fs_inicio", JSON.stringify({ state: inicio.state, verifier: inicio.codeVerifier, id }), {
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    maxAge: 600,
    path: "/api/familysearch",
  });
  return NextResponse.redirect(inicio.url);
}
