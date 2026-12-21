import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { expedienteDesdeDatosIniciales } from "../dominio/entrada.js";
import { Expediente } from "../dominio/expediente.js";
import { investigar } from "../agente/investigador.js";
import { leerDocumento } from "../agente/documentos.js";
import { ClienteFamilySearch, type EntornoFamilySearch } from "../agente/familysearch.js";
import { exportarGedcom } from "../export/gedcom.js";

/**
 * Uso:
 *   npm run investigar -- datos/mi-familia.json
 *   npm run investigar -- datos/mi-familia.expediente.json --presupuesto 3
 *
 * La entrada puede ser un archivo de datos iniciales (ver ejemplos/) o un
 * expediente de una investigación anterior, que se continúa.
 */

const AYUDA = `Uso: npm run investigar -- <archivo.json> [--presupuesto USD] [--modelo ID] [--esfuerzo low|medium|high|xhigh|max] [--salida ruta] [--nota "texto"] [--nota-archivo ruta.txt] [--documento acta.jpg ...]

--nota y --nota-archivo pasan información nueva de la familia (un testimonio) al continuar una investigación.
--documento adjunta una foto o PDF de un acta (JPG, PNG, WEBP, GIF o PDF). Se puede repetir.
--familysearch usa tu sesión de FamilySearch (antes: npm run familysearch -- --app-key ...).`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      presupuesto: { type: "string", default: "5" },
      modelo: { type: "string", default: "claude-opus-5-5" },
      esfuerzo: { type: "string", default: "high" },
      salida: { type: "string" },
      nota: { type: "string" },
      "nota-archivo": { type: "string" },
      documento: { type: "string", multiple: true },
      familysearch: { type: "boolean", default: false },
      ayuda: { type: "boolean", short: "h" },
    },
  });
  const entrada = positionals[0];
  if (values.ayuda || !entrada) {
    console.log(AYUDA);
    process.exit(entrada ? 0 : 1);
  }

  let familySearch: ClienteFamilySearch | undefined;
  if (values.familysearch) {
    const sesion = JSON.parse(await readFile("datos/.familysearch.json", "utf8").catch(() => "{}")) as { token?: string; entorno?: EntornoFamilySearch; creado?: string };
    const horas = sesion.creado ? (Date.now() - Date.parse(sesion.creado)) / 36e5 : Infinity;
    if (!sesion.token || horas > 23) {
      console.log("No hay una sesión de FamilySearch vigente. Primero: npm run familysearch -- --app-key TU_APP_KEY");
      process.exit(1);
    }
    familySearch = new ClienteFamilySearch(sesion.token, sesion.entorno ?? "beta");
    console.log(`Usando FamilySearch (${familySearch.entorno}).`);
  }

  const documentos = await Promise.all((values.documento ?? []).map(leerDocumento));
  const notaFamilia = values["nota-archivo"] ? await readFile(values["nota-archivo"], "utf8") : values.nota;
  const texto = await readFile(entrada, "utf8");
  const json = JSON.parse(texto) as { version?: number };
  const expediente = json.version === 1 ? Expediente.desdeJSON(texto) : expedienteDesdeDatosIniciales(json);
  const base = entrada.replace(/(\.expediente)?\.json$/, "");
  const salida = values.salida ?? `${base}.expediente.json`;
  await mkdir(path.dirname(salida), { recursive: true });
  const guardar = () => writeFile(salida, expediente.aJSON(), "utf8");
  await guardar();

  console.log(`Investigando "${expediente.datos.titulo}" · presupuesto ${values.presupuesto} USD · modelo ${values.modelo}`);
  console.log(`El expediente se guarda en ${salida} después de cada paso.\n`);

  try {
    const r = await investigar(expediente, {
      modelo: values.modelo,
      presupuestoUSD: Number(values.presupuesto),
      esfuerzo: values.esfuerzo as "high",
      notaFamilia,
      documentos,
      familySearch,
      alAvanzar: async (ev) => {
        if (ev.tipo === "respuesta") {
          console.log(`· paso ${ev.iteracion} (${ev.costoUSD.toFixed(3)} USD, total ${ev.totalUSD.toFixed(2)} USD)`);
          await guardar();
        } else if (ev.tipo === "herramienta") {
          console.log(`  ${ev.error ? "✗" : "✓"} ${ev.nombre}: ${ev.resultado.slice(0, 160).replace(/\n/g, " ")}`);
        }
      },
    });
    await guardar();
    const ged = `${base}.ged`;
    await writeFile(ged, exportarGedcom(expediente.datos), "utf8");
    console.log(`\nFin: ${r.motivoFin}. Costo: ${r.costo.resumen()}`);
    console.log(`Expediente: ${salida}\nGEDCOM (solo relaciones respaldadas): ${ged}\n`);
    console.log(r.resumenFinal);
  } catch (err) {
    await guardar();
    if (err instanceof Anthropic.AuthenticationError) {
      console.error("No hay credenciales válidas para la API de Claude. Ejecuta `ant auth login` o define ANTHROPIC_API_KEY.");
    } else if (err instanceof Anthropic.RateLimitError) {
      console.error("Límite de uso de la API alcanzado. Vuelve a ejecutar con el expediente para continuar.");
    } else if (err instanceof Anthropic.APIError) {
      console.error(`Error de la API (${err.status}): ${err.message}`);
    } else {
      throw err;
    }
    process.exit(1);
  }
}

await main();
