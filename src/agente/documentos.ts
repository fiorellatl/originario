import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";

/**
 * Documentos que aporta la familia: fotos o escaneos de actas (JPG, PNG, WEBP,
 * GIF) y PDF. Se envían al agente para que los lea, transcriba y cite.
 */

export interface Documento {
  nombre: string;
  tipo: "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "application/pdf";
  base64: string;
}

const TIPOS: Record<string, Documento["tipo"]> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

/** Límite de la API por imagen; los PDF se limitan por el total de la petición. */
const MAX_IMAGEN_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 30 * 1024 * 1024;

/** Documento a partir de bytes ya cargados (p. ej. desde el almacén de la web). */
export function documentoDesdeBytes(nombre: string, datos: Buffer): Documento {
  const tipo = TIPOS[path.extname(nombre).toLowerCase()];
  if (!tipo) throw new Error(`"${nombre}": formato no admitido. Usa JPG, PNG, WEBP, GIF o PDF.`);
  return { nombre, tipo, base64: datos.toString("base64") };
}

export async function leerDocumento(ruta: string): Promise<Documento> {
  const ext = path.extname(ruta).toLowerCase();
  const tipo = TIPOS[ext];
  if (!tipo) {
    throw new Error(`"${ruta}": formato no admitido. Usa JPG, PNG, WEBP, GIF o PDF.`);
  }
  const { size } = await stat(ruta);
  const max = tipo === "application/pdf" ? MAX_PDF_BYTES : MAX_IMAGEN_BYTES;
  if (size > max) {
    throw new Error(
      `"${ruta}" pesa ${(size / 1024 / 1024).toFixed(1)} MB y el máximo es ${max / 1024 / 1024} MB. Reduce la foto o divide el PDF.`,
    );
  }
  return { nombre: path.basename(ruta), tipo, base64: (await readFile(ruta)).toString("base64") };
}

export function bloquesDeDocumentos(docs: Documento[]): Anthropic.Beta.Messages.BetaContentBlockParam[] {
  return docs.flatMap((d, i): Anthropic.Beta.Messages.BetaContentBlockParam[] => [
    { type: "text", text: `Documento ${i + 1}: "${d.nombre}"` },
    d.tipo === "application/pdf"
      ? { type: "document", title: d.nombre, source: { type: "base64", media_type: d.tipo, data: d.base64 } }
      : { type: "image", source: { type: "base64", media_type: d.tipo, data: d.base64 } },
  ]);
}

export const INSTRUCCIONES_DOCUMENTOS = `La familia adjunta documentos. Para cada uno:
1. Léelo completo y transcribe literalmente las partes que nombran personas, fechas, lugares y parentescos. Si una palabra no se lee, escribe [ilegible]; no la adivines.
2. Decide qué es: una foto o escaneo del libro o acta original (formato imagen_de_original), una copia o extracto certificado por la institución (copia_certificada), o una transcripción, índice o resumen. Si no estás seguro, elige el formato más bajo.
3. Regístralo como fuente con la institución, localidad, fecha, número de acta, libro y folio que figuren, y pon el nombre del archivo en observaciones.
4. Registra o actualiza las afirmaciones que el documento prueba, citándolo con la transcripción. Compara con lo que ya hay: si coincide, sube el nivel; si no, registra la contradicción.
5. Los datos de personas vivas que aparezcan en el documento se registran, pero no se investigan más.`;
