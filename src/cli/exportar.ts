import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { construirArbol } from "../dominio/arbol.js";
import { auditar } from "../dominio/auditor.js";
import { Expediente } from "../dominio/expediente.js";
import { exportarGedcom } from "../export/gedcom.js";

/**
 * Uso: npm run exportar -- datos/mi-familia.expediente.json [--todo]
 * Escribe el GEDCOM y muestra el árbol respaldado y las alertas del auditor.
 * --todo incluye también relaciones POSIBLE y NO_VERIFICADO en el GEDCOM.
 */

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { todo: { type: "boolean", default: false }, salida: { type: "string" } },
});
const entrada = positionals[0];
if (!entrada) {
  console.log("Uso: npm run exportar -- <expediente.json> [--todo] [--salida archivo.ged]");
  process.exit(1);
}

const expediente = Expediente.desdeJSON(await readFile(entrada, "utf8"));
const salida = values.salida ?? entrada.replace(/(\.expediente)?\.json$/, values.todo ? ".completo.ged" : ".ged");
await writeFile(salida, exportarGedcom(expediente.datos, { incluirNoRespaldadas: values.todo }), "utf8");

const arbol = construirArbol(expediente.datos);
console.log("Árbol respaldado:");
for (const n of arbol.nodos) {
  const nac = n.privada ? "" : n.nacimiento ? ` · n. ${n.nacimiento.fecha ?? "?"} (${n.nacimiento.nivel})` : "";
  console.log(`${"  ".repeat(n.generacion)}${n.privada ? "Privado" : n.nombre}${nac}`);
}
console.log(`\nRelaciones sin respaldo suficiente: ${arbol.relacionesPendientes.length}`);
const alertas = auditar(expediente.datos);
if (alertas.length) {
  console.log("\nAlertas del auditor:");
  for (const a of alertas) console.log(`- (${a.gravedad}) ${a.mensaje}`);
}
console.log(`\nGEDCOM escrito en ${salida}`);
