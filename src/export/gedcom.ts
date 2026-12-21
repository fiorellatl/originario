import { esRespaldada } from "../dominio/evidencia.js";
import { seTrataComoViva } from "../dominio/privacidad.js";
import type { Afirmacion, DatosExpediente, NivelEvidencia, Persona } from "../dominio/tipos.js";

/**
 * Exportación a GEDCOM 5.5.1 (el formato que leen FamilySearch, MyHeritage,
 * Ancestry, Gramps y casi cualquier programa de genealogía).
 *
 * - Cada dato lleva sus fuentes (SOUR) con la transcripción y una calidad (QUAY).
 * - Las familias (FAM) se arman solo con relaciones CONFIRMADO o MUY_PROBABLE,
 *   salvo que se pida lo contrario.
 * - Las personas vivas salen como "Privado", sin fechas ni lugares.
 */

export interface OpcionesGedcom {
  /** Incluir también relaciones POSIBLE y NO_VERIFICADO. Por defecto, no. */
  incluirNoRespaldadas?: boolean;
  fecha?: Date;
}

const QUAY: Record<NivelEvidencia, string> = {
  CONFIRMADO: "3",
  MUY_PROBABLE: "2",
  POSIBLE: "1",
  NO_VERIFICADO: "0",
  CONTRADICHO: "0",
};

const ETIQUETA_EVENTO: Partial<Record<Afirmacion["tipo"], string>> = {
  nacimiento: "BIRT",
  bautismo: "BAPM",
  defuncion: "DEAT",
  sepultura: "BURI",
  residencia: "RESI",
  ocupacion: "OCCU",
  migracion: "EMIG",
};

const MESES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function fechaGedcom(d: Date): string {
  return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Una línea GEDCOM con texto largo o de varias líneas, usando CONT y CONC. */
function lineasTexto(nivel: number, etiqueta: string, texto: string): string[] {
  const salida: string[] = [];
  const renglones = texto.replace(/\r/g, "").split("\n");
  renglones.forEach((renglon, i) => {
    const trozos = renglon.match(/.{1,200}/gsu) ?? [""];
    trozos.forEach((trozo, j) => {
      if (i === 0 && j === 0) salida.push(`${nivel} ${etiqueta} ${trozo}`.trimEnd());
      else if (j === 0) salida.push(`${nivel + 1} CONT ${trozo}`.trimEnd());
      else salida.push(`${nivel + 1} CONC ${trozo}`);
    });
  });
  return salida;
}

function limpiar(texto: string): string {
  return texto.replace(/@/g, "@@").replace(/\s*\n\s*/g, " ").trim();
}

export function exportarGedcom(datos: DatosExpediente, opciones: OpcionesGedcom = {}): string {
  const incluir = (a: Afirmacion) =>
    a.nivel !== "CONTRADICHO" && (opciones.incluirNoRespaldadas || esRespaldada(a.nivel));

  const idPersona = new Map(datos.personas.map((p, i) => [p.id, `@I${i + 1}@`]));
  const idFuente = new Map(datos.fuentes.map((f, i) => [f.id, `@S${i + 1}@`]));
  const privadas = new Set(datos.personas.filter((p) => seTrataComoViva(p, datos)).map((p) => p.id));

  const lineas: string[] = [
    "0 HEAD",
    "1 SOUR ORIGINARIO",
    "2 NAME Originario",
    "2 VERS 0.1",
    `1 DATE ${fechaGedcom(opciones.fecha ?? new Date())}`,
    "1 GEDC",
    "2 VERS 5.5.1",
    "2 FORM LINEAGE-LINKED",
    "1 CHAR UTF-8",
    "1 LANG Spanish",
    ...lineasTexto(1, "NOTE", `${limpiar(datos.titulo)}. Calidad de fuentes (QUAY): 3 = CONFIRMADO, 2 = MUY PROBABLE, 1 = POSIBLE, 0 = NO VERIFICADO.`),
  ];

  // Familias: una por pareja de progenitores (o progenitor solo), a partir de los hijos.
  type Familia = { id: string; padreId?: string; madreId?: string; hijos: string[] };
  const familias = new Map<string, Familia>();
  const familiaDe = (padreId?: string, madreId?: string) => {
    const clave = `${padreId ?? ""}|${madreId ?? ""}`;
    let f = familias.get(clave);
    if (!f) {
      f = { id: `@F${familias.size + 1}@`, padreId, madreId, hijos: [] };
      familias.set(clave, f);
    }
    return f;
  };
  for (const hijo of datos.personas) {
    const progenitor = (tipo: "padre_de" | "madre_de") => {
      const rels = datos.afirmaciones.filter((a) => a.tipo === tipo && a.objetoId === hijo.id && incluir(a));
      const ids = new Set(rels.map((r) => r.sujetoId));
      return ids.size === 1 ? [...ids][0] : undefined; // con candidatos en conflicto no se elige ninguno
    };
    const padreId = progenitor("padre_de");
    const madreId = progenitor("madre_de");
    if (padreId || madreId) familiaDe(padreId, madreId).hijos.push(hijo.id);
  }
  for (const a of datos.afirmaciones) {
    if (a.tipo !== "conyuge_de" || !a.objetoId || !incluir(a)) continue;
    const [x, y] = [a.sujetoId, a.objetoId];
    const px = datos.personas.find((p) => p.id === x);
    const [padreId, madreId] = px?.sexo === "F" ? [y, x] : [x, y];
    familiaDe(padreId, madreId);
  }

  const citasDe = (a: Afirmacion, nivel: number): string[] => {
    const salida: string[] = [];
    for (const c of a.citas) {
      const ref = idFuente.get(c.fuenteId);
      if (!ref) continue;
      salida.push(`${nivel} SOUR ${ref}`);
      if (c.ubicacion) salida.push(`${nivel + 1} PAGE ${limpiar(c.ubicacion)}`);
      salida.push(`${nivel + 1} QUAY ${QUAY[a.nivel]}`);
      if (c.transcripcion) {
        salida.push(`${nivel + 1} DATA`);
        salida.push(...lineasTexto(nivel + 2, "TEXT", c.transcripcion.replace(/@/g, "@@")));
      }
    }
    return salida;
  };

  const nota = (a: Afirmacion) => lineasTexto(2, "NOTE", `Nivel de evidencia: ${a.nivel}. ${limpiar(a.razonamiento)}`);

  for (const p of datos.personas) {
    const ref = idPersona.get(p.id)!;
    lineas.push(`0 ${ref} INDI`);
    if (privadas.has(p.id)) {
      lineas.push("1 NAME Privado /Privado/", "1 RESN privacy");
    } else {
      lineas.push(...nombreGedcom(p));
      if (p.sexo) lineas.push(`1 SEX ${p.sexo}`);
      for (const a of datos.afirmaciones) {
        if (a.sujetoId !== p.id || a.nivel === "CONTRADICHO") continue;
        const etiqueta = ETIQUETA_EVENTO[a.tipo];
        if (etiqueta) {
          lineas.push(etiqueta === "OCCU" ? `1 OCCU ${limpiar(a.valor ?? "")}`.trimEnd() : `1 ${etiqueta}`);
        } else if (a.tipo === "matrimonio" || a.tipo === "otro") {
          lineas.push("1 EVEN", `2 TYPE ${a.tipo === "matrimonio" ? "Matrimonio" : limpiar(a.valor ?? "Otro")}`);
        } else continue;
        if (a.fecha) lineas.push(`2 DATE ${a.fecha}`);
        if (a.lugar) lineas.push(`2 PLAC ${limpiar(a.lugar)}`);
        lineas.push(...nota(a), ...citasDe(a, 2));
      }
      if (p.notas) lineas.push(...lineasTexto(1, "NOTE", limpiar(p.notas)));
    }
    for (const f of familias.values()) {
      if (f.hijos.includes(p.id)) lineas.push(`1 FAMC ${f.id}`);
      if (f.padreId === p.id || f.madreId === p.id) lineas.push(`1 FAMS ${f.id}`);
    }
  }

  for (const f of familias.values()) {
    lineas.push(`0 ${f.id} FAM`);
    if (f.padreId) lineas.push(`1 HUSB ${idPersona.get(f.padreId)}`);
    if (f.madreId) lineas.push(`1 WIFE ${idPersona.get(f.madreId)}`);
    for (const h of f.hijos) lineas.push(`1 CHIL ${idPersona.get(h)}`);
  }

  for (const f of datos.fuentes) {
    lineas.push(`0 ${idFuente.get(f.id)} SOUR`);
    lineas.push(...lineasTexto(1, "TITL", limpiar(f.titulo)));
    const autor = [f.institucion, f.archivo].filter(Boolean).join(", ");
    if (autor) lineas.push(`1 AUTH ${limpiar(autor)}`);
    const publ = [f.localidad, f.pais, f.fechaDocumento].filter(Boolean).join(", ");
    if (publ) lineas.push(`1 PUBL ${limpiar(publ)}`);
    if (f.signatura) lineas.push(`1 REFN ${limpiar(f.signatura)}`);
    const detalles = [
      `Categoría: ${f.categoria}. Formato consultado: ${f.formato}. Consultado: ${f.fechaConsulta}.`,
      f.url ? `URL: ${f.url}` : "",
      f.observaciones ? `Observaciones: ${limpiar(f.observaciones)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    lineas.push(...lineasTexto(1, "NOTE", detalles.replace(/@/g, "@@")));
  }

  lineas.push("0 TRLR");
  return lineas.join("\n") + "\n";
}

function nombreGedcom(p: Persona): string[] {
  const apellidos = [p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(" ");
  const lineas = [
    `1 NAME ${limpiar(p.nombres)} /${limpiar(apellidos)}/`,
    `2 GIVN ${limpiar(p.nombres)}`,
    `2 SURN ${limpiar(apellidos)}`,
  ];
  for (const v of p.variantes) lineas.push(`1 NAME ${limpiar(v)}`, "2 TYPE aka");
  return lineas;
}
