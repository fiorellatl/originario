import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Almacén en archivos para el MVP: una carpeta por investigación.
 * Se reemplazará por Supabase al publicar la web.
 */

export type EstadoTrabajo = "investigando" | "listo" | "error";

export interface Avance {
  t: string;
  texto: string;
}

export interface Registro {
  id: string;
  creado: string;
  actualizado: string;
  estado: EstadoTrabajo;
  avances: Avance[];
  costoUSD: number;
  resumen?: string;
  error?: string;
  documentos: string[];
}

const RAIZ = process.env.ORIGINARIO_DATOS_WEB ?? path.join(process.cwd(), "datos", "web");

const ID_VALIDO = /^[0-9a-f-]{36}$/;

function carpeta(id: string): string {
  if (!ID_VALIDO.test(id)) throw new Error("Identificador no válido");
  return path.join(RAIZ, id);
}

async function escribirAtomico(ruta: string, contenido: string | Buffer) {
  const tmp = `${ruta}.${process.pid}.tmp`;
  await writeFile(tmp, contenido);
  await rename(tmp, ruta);
}

export async function crearRegistro(expedienteJSON: string): Promise<Registro> {
  const id = randomUUID();
  const ahora = new Date().toISOString();
  const r: Registro = { id, creado: ahora, actualizado: ahora, estado: "investigando", avances: [], costoUSD: 0, documentos: [] };
  await mkdir(path.join(carpeta(id), "documentos"), { recursive: true });
  await escribirAtomico(path.join(carpeta(id), "expediente.json"), expedienteJSON);
  await guardarRegistro(r);
  return r;
}

export async function leerRegistro(id: string): Promise<Registro | undefined> {
  try {
    return JSON.parse(await readFile(path.join(carpeta(id), "registro.json"), "utf8")) as Registro;
  } catch {
    return undefined;
  }
}

export async function guardarRegistro(r: Registro): Promise<void> {
  r.actualizado = new Date().toISOString();
  await escribirAtomico(path.join(carpeta(r.id), "registro.json"), JSON.stringify(r, null, 1));
}

export async function leerExpediente(id: string): Promise<string> {
  return readFile(path.join(carpeta(id), "expediente.json"), "utf8");
}

export async function guardarExpediente(id: string, json: string): Promise<void> {
  await escribirAtomico(path.join(carpeta(id), "expediente.json"), json);
}

export async function guardarDocumento(id: string, nombre: string, datos: Buffer): Promise<string> {
  const seguro = nombre.normalize("NFKD").replace(/[^\w.-]+/g, "_").slice(-80) || "documento";
  const ruta = path.join(carpeta(id), "documentos", `${Date.now()}-${seguro}`);
  await writeFile(ruta, datos);
  return ruta;
}

/** Cuántas investigaciones siguen en curso (para no gastar de más). */
export async function investigacionesActivas(): Promise<number> {
  const ids = await readdir(RAIZ).catch(() => [] as string[]);
  let n = 0;
  for (const id of ids) {
    if (!ID_VALIDO.test(id)) continue;
    const r = await leerRegistro(id);
    // Una investigación sin novedades en 30 minutos se da por caída.
    if (r?.estado === "investigando" && Date.now() - Date.parse(r.actualizado) < 30 * 60_000) n++;
  }
  return n;
}
