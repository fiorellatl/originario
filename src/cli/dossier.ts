import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { expedienteDesdeDatosIniciales } from "../dominio/entrada.js";
import { Expediente } from "../dominio/expediente.js";
import { generarDossier } from "../dossier/dossier.js";

/**
 * Uso: npm run dossier -- datos/mi-familia.expediente.json [opciones]
 *   --titulo "..."          título de la portada
 *   --subtitulo "..."       línea bajo el título
 *   --dedicatoria "..."     texto breve en la portada
 *   --ocultar-vivos         no muestra ni el nombre de las personas vivas
 *   --excluir-fuente F3     deja fuera una fuente (se puede repetir)
 *   --excluir-texto Pachitea  omite todo dato, pendiente o nota que mencione esa palabra (se puede repetir)
 *   --fuentes               solo lista las fuentes con su id, para decidir cuáles excluir
 *   --generaciones 4        generaciones del árbol dibujado
 *   --salida archivo.html
 * Escribe un HTML listo para imprimir: ábrelo en Chrome o Edge → Imprimir → Guardar como PDF.
 */

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    titulo: { type: "string" },
    subtitulo: { type: "string" },
    dedicatoria: { type: "string" },
    "ocultar-vivos": { type: "boolean", default: false },
    "excluir-fuente": { type: "string", multiple: true },
    "excluir-texto": { type: "string", multiple: true },
    fuentes: { type: "boolean", default: false },
    generaciones: { type: "string" },
    salida: { type: "string" },
  },
});

const entrada = positionals[0];
if (!entrada) {
  console.log("Uso: npm run dossier -- <expediente.json> [--titulo ...] [--excluir-fuente F3] [--fuentes]");
  process.exit(1);
}

const texto = await readFile(entrada, "utf8");
const json = JSON.parse(texto) as { version?: number };
// Acepta un expediente o, para una vista previa, el archivo de datos iniciales de la familia.
const expediente = json.version === 1 ? Expediente.desdeJSON(texto) : expedienteDesdeDatosIniciales(json);

if (values.fuentes) {
  console.log("Fuentes del expediente (usa --excluir-fuente <id> para dejar alguna fuera):\n");
  for (const f of expediente.datos.fuentes) {
    const marca = f.reservada ? " [reservada]" : "";
    console.log(`${f.id}  ${f.titulo}${marca}${f.url ? `\n      ${f.url}` : ""}`);
  }
  process.exit(0);
}

const generaciones = values.generaciones ? Number(values.generaciones) : undefined;
const html = generarDossier(expediente.datos, {
  titulo: values.titulo,
  subtitulo: values.subtitulo,
  dedicatoria: values.dedicatoria,
  ocultarVivos: values["ocultar-vivos"],
  excluirFuentes: values["excluir-fuente"],
  excluirTextos: values["excluir-texto"],
  maxGeneraciones: generaciones && generaciones > 0 ? generaciones : undefined,
});
const salida = values.salida ?? entrada.replace(/(\.expediente)?\.json$/, "") + ".dossier.html";
await writeFile(salida, html, "utf8");
console.log(`Dossier escrito en ${salida}`);
console.log("Ábrelo en Chrome o Edge y usa Imprimir → Guardar como PDF (márgenes: predeterminados, con gráficos de fondo).");
