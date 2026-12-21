import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Almacén de la web: una "carpeta" por investigación.
 * - En tu PC: archivos en datos/web/.
 * - En Netlify (ORIGINARIO_ALMACEN=blobs): Netlify Blobs, porque las funciones no tienen disco propio.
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
  /** Turno de la investigación en curso: solo quien lo tiene puede correrla. */
  turno?: string;
  /** Lo que la familia respondió sobre cada persona del árbol. */
  respuestas?: RespuestaFamilia[];
}

export interface RespuestaFamilia {
  personaId: string;
  valor: "si" | "no";
  nota?: string;
  t: string;
  /** Ya se usó en una búsqueda. */
  enviada?: boolean;
}

interface Backend {
  leer(clave: string): Promise<Buffer | undefined>;
  escribir(clave: string, datos: string | Buffer): Promise<void>;
  /** Primeros segmentos de las claves (los ids). */
  ids(): Promise<string[]>;
}

const ID_VALIDO = /^[0-9a-f-]{36}$/;

function validar(id: string): string {
  if (!ID_VALIDO.test(id)) throw new Error("Identificador no válido");
  return id;
}

function backendArchivos(): Backend {
  const raiz = process.env.ORIGINARIO_DATOS_WEB ?? path.join(process.cwd(), "datos", "web");
  return {
    async leer(clave) {
      return readFile(path.join(raiz, clave)).catch(() => undefined);
    },
    async escribir(clave, datos) {
      const ruta = path.join(raiz, clave);
      await mkdir(path.dirname(ruta), { recursive: true });
      const tmp = `${ruta}.${process.pid}.tmp`;
      await writeFile(tmp, datos, clave.endsWith("familysearch.json") ? { mode: 0o600 } : undefined);
      await rename(tmp, ruta);
    },
    async ids() {
      return (await readdir(raiz).catch(() => [] as string[])).filter((x) => ID_VALIDO.test(x));
    },
  };
}

function backendBlobs(): Backend {
  // Importación diferida: el paquete solo hace falta en Netlify.
  const tienda = import("@netlify/blobs").then(({ getStore }) => getStore({ name: "investigaciones", consistency: "strong" }));
  return {
    async leer(clave) {
      const d = await (await tienda).get(clave, { type: "arrayBuffer" });
      return d === null ? undefined : Buffer.from(d);
    },
    async escribir(clave, datos) {
      const cuerpo = typeof datos === "string" ? datos : new Uint8Array(datos).buffer;
      await (await tienda).set(clave, cuerpo as string | ArrayBuffer);
    },
    async ids() {
      const { directories } = await (await tienda).list({ directories: true });
      return directories.filter((x) => ID_VALIDO.test(x));
    },
  };
}

let backend: Backend | undefined;
function b(): Backend {
  backend ??= process.env.ORIGINARIO_ALMACEN === "blobs" ? backendBlobs() : backendArchivos();
  return backend;
}

export const enNetlify = () => process.env.ORIGINARIO_ALMACEN === "blobs";

export async function crearRegistro(expedienteJSON: string): Promise<Registro> {
  const id = randomUUID();
  const ahora = new Date().toISOString();
  const r: Registro = { id, creado: ahora, actualizado: ahora, estado: "investigando", avances: [], costoUSD: 0, documentos: [] };
  await b().escribir(`${id}/expediente.json`, expedienteJSON);
  await guardarRegistro(r);
  return r;
}

export async function leerRegistro(id: string): Promise<Registro | undefined> {
  const d = await b().leer(`${validar(id)}/registro.json`);
  return d ? (JSON.parse(d.toString("utf8")) as Registro) : undefined;
}

export async function guardarRegistro(r: Registro): Promise<void> {
  r.actualizado = new Date().toISOString();
  await b().escribir(`${validar(r.id)}/registro.json`, JSON.stringify(r, null, 1));
}

export async function leerExpediente(id: string): Promise<string> {
  const d = await b().leer(`${validar(id)}/expediente.json`);
  if (!d) throw new Error("No encontramos el expediente");
  return d.toString("utf8");
}

export async function guardarExpediente(id: string, json: string): Promise<void> {
  await b().escribir(`${validar(id)}/expediente.json`, json);
}

/** Guarda un documento subido y devuelve su nombre dentro de la investigación. */
export async function guardarDocumento(id: string, nombre: string, datos: Buffer): Promise<string> {
  const seguro = nombre.normalize("NFKD").replace(/[^\w.-]+/g, "_").slice(-80) || "documento";
  const archivo = `${Date.now()}-${seguro}`;
  await b().escribir(`${validar(id)}/documentos/${archivo}`, datos);
  return archivo;
}

export async function leerArchivoDocumento(id: string, archivo: string): Promise<Buffer> {
  if (!/^[\w.-]+$/.test(archivo)) throw new Error("Nombre de documento no válido");
  const d = await b().leer(`${validar(id)}/documentos/${archivo}`);
  if (!d) throw new Error(`No encontramos el documento ${archivo}`);
  return d;
}

export async function leerPrivado(id: string, nombre: string): Promise<string | undefined> {
  return (await b().leer(`${validar(id)}/${nombre}`))?.toString("utf8");
}

export async function guardarPrivado(id: string, nombre: string, contenido: string): Promise<void> {
  await b().escribir(`${validar(id)}/${nombre}`, contenido);
}

/** Una investigación sin novedades en 20 minutos se da por caída. */
export function sigueActiva(r: Registro): boolean {
  return r.estado === "investigando" && Date.now() - Date.parse(r.actualizado) < 20 * 60_000;
}

/** Cuántas investigaciones siguen en curso (para no gastar de más). */
export async function investigacionesActivas(): Promise<number> {
  let n = 0;
  for (const id of await b().ids()) {
    const r = await leerRegistro(id).catch(() => undefined);
    if (r && sigueActiva(r)) n++;
  }
  return n;
}
