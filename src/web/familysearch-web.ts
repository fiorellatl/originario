import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ClienteFamilySearch, type ConfigFamilySearch, type EntornoFamilySearch } from "../agente/familysearch.js";

/** Configuración de FamilySearch para la web, o undefined si aún no hay app key. */
export function configWeb(origen: string): ConfigFamilySearch | undefined {
  const appKey = process.env.FAMILYSEARCH_APP_KEY;
  if (!appKey) return undefined;
  const entorno = (process.env.FAMILYSEARCH_ENTORNO === "produccion" ? "produccion" : "beta") as EntornoFamilySearch;
  const base = process.env.ORIGINARIO_URL ?? origen;
  return { appKey, entorno, redirectUri: `${base}/api/familysearch/volver` };
}

const RAIZ = process.env.ORIGINARIO_DATOS_WEB ?? path.join(process.cwd(), "datos", "web");

/** La sesión se guarda junto a la investigación y vence a las 23 horas. */
export async function guardarSesion(id: string, token: string, entorno: EntornoFamilySearch) {
  await writeFile(path.join(RAIZ, id, "familysearch.json"), JSON.stringify({ token, entorno, creado: new Date().toISOString() }), { mode: 0o600 });
}

export async function clienteDeInvestigacion(id: string): Promise<ClienteFamilySearch | undefined> {
  try {
    const s = JSON.parse(await readFile(path.join(RAIZ, id, "familysearch.json"), "utf8")) as { token: string; entorno: EntornoFamilySearch; creado: string };
    if (Date.now() - Date.parse(s.creado) > 23 * 36e5) return undefined;
    return new ClienteFamilySearch(s.token, s.entorno);
  } catch {
    return undefined;
  }
}
