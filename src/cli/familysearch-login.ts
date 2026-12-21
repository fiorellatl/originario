import { exec } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { canjearCodigo, urlInicioSesion, type ConfigFamilySearch, type EntornoFamilySearch } from "../agente/familysearch.js";

/**
 * Inicia sesión en FamilySearch con tu propia cuenta y guarda el token en
 * datos/.familysearch.json (esa carpeta no se sube al repositorio).
 *
 *   npm run familysearch -- --app-key TU_APP_KEY [--entorno beta|produccion] [--puerto 5000]
 *
 * La app key también puede ir en la variable FAMILYSEARCH_APP_KEY.
 * La dirección http://127.0.0.1:<puerto>/familysearch debe estar registrada
 * como "redirect URI" de la app en FamilySearch.
 */

const { values } = parseArgs({
  options: {
    "app-key": { type: "string" },
    entorno: { type: "string", default: "beta" },
    puerto: { type: "string", default: "5000" },
  },
});

const appKey = values["app-key"] ?? process.env.FAMILYSEARCH_APP_KEY;
if (!appKey) {
  console.log("Falta la app key. Uso: npm run familysearch -- --app-key TU_APP_KEY [--entorno beta|produccion]");
  process.exit(1);
}
const entorno = (values.entorno === "produccion" ? "produccion" : "beta") as EntornoFamilySearch;
const puerto = Number(values.puerto);
const config: ConfigFamilySearch = { appKey, entorno, redirectUri: `http://127.0.0.1:${puerto}/familysearch` };
const inicio = urlInicioSesion(config);

const pagina = (titulo: string, texto: string) =>
  `<!doctype html><meta charset="utf-8"><title>${titulo}</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;line-height:1.5"><h1 style="font-weight:500">${titulo}</h1><p>${texto}</p></body>`;

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${puerto}`);
  if (url.pathname !== "/familysearch") {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const error = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  if (error || !code || url.searchParams.get("state") !== inicio.state) {
    res.end(pagina("No se pudo iniciar sesión", error ? `FamilySearch respondió: ${error}` : "La respuesta no coincide con este inicio de sesión. Vuelve a intentarlo."));
    console.error("No se pudo iniciar sesión:", error ?? "respuesta inválida");
    servidor.close();
    process.exitCode = 1;
    return;
  }
  try {
    const token = await canjearCodigo(config, code, inicio.codeVerifier);
    await mkdir("datos", { recursive: true });
    await writeFile("datos/.familysearch.json", JSON.stringify({ token, entorno, creado: new Date().toISOString() }, null, 2), "utf8");
    res.end(pagina("Listo", "Ya iniciaste sesión en FamilySearch. Puedes cerrar esta pestaña y volver a la terminal."));
    console.log(`Sesión guardada en datos/.familysearch.json (entorno ${entorno}). Dura como máximo 24 horas.`);
    console.log("Ahora: npm run investigar -- datos/tu-familia.expediente.json --familysearch");
  } catch (err) {
    res.end(pagina("No se pudo iniciar sesión", err instanceof Error ? err.message : String(err)));
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    servidor.close();
  }
});

servidor.listen(puerto, "127.0.0.1", () => {
  console.log(`Abriendo FamilySearch (${entorno}) para que inicies sesión con tu cuenta...`);
  console.log(`Si el navegador no se abre, copia esta dirección:\n${inicio.url}\n`);
  const abrir = process.platform === "win32" ? `start "" "${inicio.url}"` : process.platform === "darwin" ? `open "${inicio.url}"` : `xdg-open "${inicio.url}"`;
  exec(abrir, { shell: process.platform === "win32" ? "cmd.exe" : undefined });
});
