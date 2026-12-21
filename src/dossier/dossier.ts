import { construirArbol, type NodoArbol } from "../dominio/arbol.js";
import { compararNivel } from "../dominio/evidencia.js";
import { nombreCompleto } from "../dominio/expediente.js";
import { anioAproximado } from "../dominio/fechas.js";
import { seTrataComoViva } from "../dominio/privacidad.js";
import type { Afirmacion, DatosExpediente, Fuente, NivelEvidencia, Persona } from "../dominio/tipos.js";
import { anioCorto, fechaLegible } from "./fechas-es.js";
import { ciudadDe, compararLugares, lugarBreve, paisDe } from "./lugares.js";

/**
 * Dossier familiar: un HTML autocontenido, diseñado para imprimirse o
 * guardarse como PDF desde el navegador (A4).
 *
 * Reglas de privacidad:
 * - De las personas vivas solo se muestra el nombre (u "Persona viva" con
 *   `ocultarVivos`), nunca fechas, lugares ni documentos.
 * - Las fuentes reservadas no aparecen, y un dato que solo se apoya en ellas tampoco.
 */

export interface OpcionesDossier {
  titulo?: string;
  subtitulo?: string;
  /** Dedicatoria opcional para la portada. */
  dedicatoria?: string;
  ocultarVivos?: boolean;
  /** Ids de fuentes que no deben aparecer (se suman a las marcadas como reservadas). */
  excluirFuentes?: string[];
  /** Palabras que no deben aparecer: se omite cualquier dato, pendiente o nota que las mencione. */
  excluirTextos?: string[];
  maxGeneraciones?: number;
  fecha?: Date;
}

const ETIQUETA_NIVEL: Record<NivelEvidencia, string> = {
  CONFIRMADO: "Confirmado",
  MUY_PROBABLE: "Muy probable",
  POSIBLE: "Posible",
  NO_VERIFICADO: "Por verificar",
  CONTRADICHO: "Contradicho",
};

const EXPLICACION_NIVEL: Record<NivelEvidencia, string> = {
  CONFIRMADO: "Lo prueba un documento original, su imagen o una copia certificada.",
  MUY_PROBABLE: "Coinciden dos o más fuentes independientes, sin un documento original.",
  POSIBLE: "Hay una pista razonable que falta comprobar.",
  NO_VERIFICADO: "Lo cuenta la familia o un árbol de terceros; aún sin documento.",
  CONTRADICHO: "Hay documentos que no coinciden.",
};

const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function esc(texto: string | undefined): string {
  return (texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function insignia(nivel: NivelEvidencia): string {
  return `<span class="nivel nivel-${nivel.toLowerCase()}">${ETIQUETA_NIVEL[nivel]}</span>`;
}

interface Contexto {
  datos: DatosExpediente;
  privadas: Set<string>;
  ocultarVivos: boolean;
  /** Fuentes visibles en orden de aparición → número de referencia. */
  numeroFuente: Map<string, number>;
  fuentesVisibles: Map<string, Fuente>;
}

function nombreVisible(c: Contexto, p: Persona): string {
  if (c.privadas.has(p.id) && c.ocultarVivos) return "Persona viva";
  return nombreCompleto(p).replace(/^\(nombre desconocido\)\s*/, "");
}

/** Citas a fuentes visibles; una afirmación sin ninguna, pero que tenía citas, queda oculta. */
function citasVisibles(c: Contexto, a: Afirmacion) {
  return a.citas.filter((x) => c.fuentesVisibles.has(x.fuenteId));
}
function afirmacionVisible(c: Contexto, a: Afirmacion): boolean {
  return a.citas.length === 0 || citasVisibles(c, a).length > 0;
}

function referencias(c: Contexto, a: Afirmacion): string {
  const numeros = [...new Set(citasVisibles(c, a).map((x) => c.numeroFuente.get(x.fuenteId)!))].sort((x, y) => x - y);
  return numeros.length ? `<sup class="ref">${numeros.join(", ")}</sup>` : "";
}

/* ---------- Árbol dibujado ---------- */

function estiloLinea(nivel: NivelEvidencia): string {
  switch (nivel) {
    case "CONFIRMADO":
      return 'stroke="#3f6b4e" stroke-width="1.8"';
    case "MUY_PROBABLE":
      return 'stroke="#3d5a80" stroke-width="1.4"';
    case "POSIBLE":
      return 'stroke="#a8741a" stroke-width="1.2" stroke-dasharray="5 4"';
    default:
      return 'stroke="#a39a8f" stroke-width="1.1" stroke-dasharray="1.5 3.5" stroke-linecap="round"';
  }
}

function partirNombre(nombre: string, max: number): [string, string?] {
  if (nombre.length <= max) return [nombre];
  const palabras = nombre.split(" ");
  let a = "";
  while (palabras.length && (a + " " + palabras[0]).trim().length <= max) a = `${a} ${palabras.shift()}`.trim();
  if (!a) a = palabras.shift()!;
  let b = palabras.join(" ");
  if (b.length > max) b = `${b.slice(0, max - 1)}…`;
  return [a, b || undefined];
}

function iniciales(p: Persona): string {
  return [p.nombres, p.apellidoPaterno]
    .filter((x) => x && !x.startsWith("("))
    .map((x) => x!.trim()[0]!.toUpperCase())
    .join("");
}

/* ---------- Posiciones de ascendencia (numeración de Sosa-Ahnentafel) ---------- */

/** Raíz = 1, padre de n = 2n, madre de n = 2n + 1. */
function numerosSosa(nodos: NodoArbol[], maxGen: number): Map<string, number> {
  const porId = new Map(nodos.map((n) => [n.personaId, n]));
  const raiz = nodos.find((n) => n.generacion === 0);
  const sosa = new Map<string, number>();
  if (!raiz) return sosa;
  const recorrer = (id: string, n: number, g: number) => {
    if (sosa.has(id) || g > maxGen) return;
    sosa.set(id, n);
    const nodo = porId.get(id);
    if (nodo?.padre && porId.has(nodo.padre.personaId)) recorrer(nodo.padre.personaId, 2 * n, g + 1);
    if (nodo?.madre && porId.has(nodo.madre.personaId)) recorrer(nodo.madre.personaId, 2 * n + 1, g + 1);
  };
  recorrer(raiz.personaId, 1, 0);
  return sosa;
}

const generacionDe = (n: number) => Math.floor(Math.log2(n));
/** 0 = rama paterna, 1 = rama materna (desde la raíz). */
const ramaDe = (n: number) => (n < 2 ? -1 : (n >> (generacionDe(n) - 1)) & 1);

function parentesco(n: number): string {
  const g = generacionDe(n);
  if (g === 0) return "";
  const hombre = n % 2 === 0;
  if (g === 1) return hombre ? "Padre" : "Madre";
  const base = ["", "", "abuel", "bisabuel", "tatarabuel", "trastatarabuel"][g];
  const lado = ramaDe(n) === 0 ? (hombre ? "paterno" : "paterna") : hombre ? "materno" : "materna";
  if (!base) return `Antepasad${hombre ? "o" : "a"} ${lado}, ${g}.ª generación`;
  return `${base[0]!.toUpperCase()}${base.slice(1)}${hombre ? "o" : "a"} ${lado}`;
}

function aniosDeVida(c: Contexto, n: NodoArbol | undefined, p: Persona): string {
  if (!n || c.privadas.has(p.id)) return "";
  const corto = (x?: string) => x?.replace(/^(\d{2})(\d{2})–\1(\d{2})$/, "$1$2/$3");
  const nac = corto(anioCorto(n.nacimiento?.fecha));
  const def = corto(anioCorto(n.defuncion?.fecha));
  // Si el dato viene de un bautismo, se dice así: no es la fecha de nacimiento.
  const esBautismo = c.datos.afirmaciones.find((a) => a.id === n.nacimiento?.afirmacionId)?.tipo === "bautismo";
  if (nac && def) return `${esBautismo ? "bau. " : ""}${nac} — ${def}`;
  if (nac) return `${esBautismo ? "bau." : "n."} ${nac}`;
  if (def) return `† ${def}`;
  return "";
}

/* ---------- Adornos ---------- */

/** Emblema: un árbol que se ramifica de dos en dos, como una ascendencia. */
function emblema(tamano: number, color: string): string {
  const ramas: string[] = [];
  const hojas: string[] = [];
  const crecer = (x: number, y: number, angulo: number, largo: number, nivel: number) => {
    const x2 = x + largo * Math.cos(angulo);
    const y2 = y + largo * Math.sin(angulo);
    ramas.push(`<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${(5 - nivel) * 0.9}"/>`);
    if (nivel === 4) {
      hojas.push(`<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="2.6"/>`);
      return;
    }
    const abre = 0.62 - nivel * 0.08;
    crecer(x2, y2, angulo - abre, largo * 0.72, nivel + 1);
    crecer(x2, y2, angulo + abre, largo * 0.72, nivel + 1);
  };
  crecer(100, 168, -Math.PI / 2, 46, 0);
  return `<svg class="emblema" width="${tamano}" height="${tamano}" viewBox="0 0 200 200" aria-hidden="true">
<circle cx="100" cy="100" r="96" fill="none" stroke="${color}" stroke-width="1.2"/>
<circle cx="100" cy="100" r="89" fill="none" stroke="${color}" stroke-width="0.6"/>
<g stroke="${color}" stroke-linecap="round">${ramas.join("")}</g>
<g fill="${color}">${hojas.join("")}</g>
<path d="M70 170 Q100 160 130 170" fill="none" stroke="${color}" stroke-width="1.2"/>
</svg>`;
}

function fleuron(color = "currentColor"): string {
  return `<svg class="fleuron" width="140" height="14" viewBox="0 0 140 14" aria-hidden="true">
<line x1="0" y1="7" x2="54" y2="7" stroke="${color}" stroke-width="0.8"/>
<path d="M70 1 L76 7 L70 13 L64 7 Z" fill="${color}"/>
<circle cx="59" cy="7" r="1.6" fill="${color}"/><circle cx="81" cy="7" r="1.6" fill="${color}"/>
<line x1="86" y1="7" x2="140" y2="7" stroke="${color}" stroke-width="0.8"/>
</svg>`;
}

function esquinas(color: string): string {
  const esquina = (t: string) =>
    `<g transform="${t}"><path d="M0 38 V0 H38" fill="none" stroke="${color}" stroke-width="1"/><path d="M8 30 V8 H30" fill="none" stroke="${color}" stroke-width="0.6"/><path d="M8 8 m-4 0 l4 -4 l4 4 l-4 4 z" fill="${color}"/></g>`;
  return `<svg class="marco" viewBox="0 0 210 297" preserveAspectRatio="none" aria-hidden="true">
<rect x="11" y="11" width="188" height="275" fill="none" stroke="${color}" stroke-width="0.5"/>
<rect x="13.5" y="13.5" width="183" height="270" fill="none" stroke="${color}" stroke-width="0.25"/>
<g transform="scale(0.26)">${esquina("translate(60 60)")}${esquina("translate(748 60) scale(-1 1)")}${esquina("translate(60 1082) scale(1 -1)")}${esquina("translate(748 1082) scale(-1 -1)")}</g>
</svg>`;
}

function cabeceraCapitulo(numero: string, titulo: string, entrada?: string): string {
  return `<header class="capitulo">
  <p class="cap-num">Capítulo ${numero}</p>
  <h2>${titulo}</h2>
  ${fleuron()}
  ${entrada ? `<p class="entrada">${entrada}</p>` : ""}
</header>`;
}

/* ---------- Árbol en abanico ---------- */

const TINTA_RAMA = [
  ["#ead8c4", "#f1e4d4", "#f6ece0", "#faf3ea", "#fcf8f2"],
  ["#d6dfd3", "#e2e9df", "#ebf0e8", "#f2f5ef", "#f7f9f5"],
];

function abanicoSVG(c: Contexto, nodos: NodoArbol[], sosa: Map<string, number>, maxGen: number): string {
  const porNumero = new Map([...sosa].map(([id, n]) => [n, id]));
  const porId = new Map(nodos.map((n) => [n.personaId, n]));
  const G = Math.max(1, Math.min(maxGen, Math.max(...[...sosa.values()].map(generacionDe))));
  const W = 1000;
  const cx = 500;
  const cy = 540;
  const r0 = 92;
  const rMax = 500;
  const ancho = (rMax - r0) / G;
  const rad = (grados: number) => (grados * Math.PI) / 180;
  const punto = (r: number, a: number) => `${(cx + r * Math.cos(rad(a))).toFixed(1)} ${(cy + r * Math.sin(rad(a))).toFixed(1)}`;
  const piezas: string[] = [];
  const bordes: string[] = [];
  const textos: string[] = [];
  const defs: string[] = [];

  for (let g = 1; g <= G; g++) {
    const slots = 2 ** g;
    const rin = r0 + (g - 1) * ancho;
    const rout = rin + ancho;
    for (let i = 0; i < slots; i++) {
      const n = slots + i;
      const hijo = porNumero.get(Math.floor(n / 2));
      if (!hijo) continue; // ni siquiera conocemos al descendiente: no se dibuja
      const a1 = 180 + (i * 180) / slots;
      const a2 = 180 + ((i + 1) * 180) / slots;
      const d = `M${punto(rin, a1)} L${punto(rout, a1)} A${rout} ${rout} 0 0 1 ${punto(rout, a2)} L${punto(rin, a2)} A${rin} ${rin} 0 0 0 ${punto(rin, a1)} Z`;
      const id = porNumero.get(n);
      if (!id) {
        piezas.push(`<path d="${d}" class="abanico-vacio"/>`);
        continue;
      }
      const rama = ramaDe(n);
      piezas.push(`<path d="${d}" fill="${TINTA_RAMA[rama]![Math.min(g - 1, 4)]}" class="abanico-pieza"/>`);
      const nodoHijo = porId.get(hijo)!;
      const rel = n % 2 === 0 ? nodoHijo.padre : nodoHijo.madre;
      if (rel) {
        bordes.push(`<path d="M${punto(rin + 2.5, a1 + 0.6)} A${rin + 2.5} ${rin + 2.5} 0 0 1 ${punto(rin + 2.5, a2 - 0.6)}" fill="none" ${estiloLinea(rel.nivel)}/>`);
      }
      const persona = c.datos.personas.find((p) => p.id === id)!;
      const nombre = nombreVisible(c, persona);
      const vida = aniosDeVida(c, porId.get(id), persona);
      const medio = (a1 + a2) / 2;
      if (g <= 2) {
        // Texto curvo, siguiendo el arco.
        const lineas = g === 1 ? [nombre] : partirNombre(nombre, 18).filter(Boolean) as string[];
        const tam = g === 1 ? 17 : 13.5;
        const total = lineas.length + (vida ? 1 : 0);
        const radioCentro = rin + ancho / 2;
        const paso = tam * 1.25;
        const filas = [...lineas.map((t) => ({ t, clase: "abanico-nombre", tam })), ...(vida ? [{ t: vida, clase: "abanico-anios", tam: tam * 0.72 }] : [])];
        filas.forEach((f, k) => {
          const r = radioCentro + ((total - 1) / 2 - k) * paso - f.tam * 0.35;
          const pid = `arco-${n}-${k}`;
          defs.push(`<path id="${pid}" d="M${punto(r, a1)} A${r} ${r} 0 0 1 ${punto(r, a2)}"/>`);
          textos.push(`<text class="${f.clase}" font-size="${f.tam.toFixed(1)}"><textPath href="#${pid}" startOffset="50%" text-anchor="middle">${esc(f.t)}</textPath></text>`);
        });
      } else {
        // Texto radial, siempre legible de izquierda a derecha.
        const giro = medio > 270 ? medio : medio - 180;
        const [l1, l2] = partirNombre(nombre, g === 3 ? 17 : 15);
        const tam = g === 3 ? 10.5 : 8.6;
        const rc = rin + ancho / 2;
        const [x, y] = punto(rc, medio).split(" ");
        const lineas = [l1, l2, vida].filter(Boolean) as string[];
        const sep = tam * 1.15;
        const spans = lineas
          .map((t, k) => `<tspan x="0" dy="${k === 0 ? (-(lineas.length - 1) * sep) / 2 + tam * 0.35 : sep}" class="${t === vida ? "abanico-anios" : "abanico-nombre"}" font-size="${(t === vida ? tam * 0.85 : tam).toFixed(1)}">${esc(t)}</tspan>`)
          .join("");
        textos.push(`<text transform="translate(${x} ${y}) rotate(${giro.toFixed(2)})" text-anchor="middle">${spans}</text>`);
      }
    }
  }
  const raiz = c.datos.personas.find((p) => p.id === porNumero.get(1));
  const nombreRaiz = raiz ? partirNombre(nombreVisible(c, raiz), 14) : [""];
  return `<svg class="abanico" viewBox="0 0 ${W} 560" role="img" aria-label="Árbol en abanico">
<defs>${defs.join("")}</defs>
${piezas.join("\n")}
<path d="M${cx - r0} ${cy} A${r0} ${r0} 0 0 1 ${cx + r0} ${cy} Z" class="abanico-raiz"/>
${bordes.join("\n")}
${textos.join("\n")}
<text x="${cx}" y="${cy - 46}" text-anchor="middle" class="abanico-raiz-texto" font-size="16">${esc(nombreRaiz[0])}</text>
${nombreRaiz[1] ? `<text x="${cx}" y="${cy - 26}" text-anchor="middle" class="abanico-raiz-texto" font-size="16">${esc(nombreRaiz[1])}</text>` : ""}
<line x1="${cx - rMax}" y1="${cy + 0.5}" x2="${cx + rMax}" y2="${cy + 0.5}" stroke="#c9bba6" stroke-width="0.8"/>
<text x="${cx - rMax + 4}" y="${cy + 16}" class="abanico-rama">Rama paterna</text>
<text x="${cx + rMax - 4}" y="${cy + 16}" class="abanico-rama" text-anchor="end">Rama materna</text>
</svg>`;
}

/* ---------- Árbol clásico ---------- */

function pedigriSVG(c: Contexto, nodos: NodoArbol[], sosa: Map<string, number>): string {
  const porId = new Map(nodos.map((n) => [n.personaId, n]));
  const G = Math.max(...[...sosa.values()].map(generacionDe)) + 1;
  const ANCHO = 1000;
  const ALTO = 600;
  const M = 6;
  const anchoCol = (ANCHO - M * 2) / G;
  const cajaW = Math.min(200, anchoCol - 24);
  const cajaH = (g: number) => (g >= 4 ? 30 : g === 3 ? 40 : 50);
  const x = (g: number) => M + g * anchoCol;
  const y = (n: number) => {
    const g = generacionDe(n);
    const i = n - 2 ** g;
    return M + ((i + 0.5) * (ALTO - M * 2)) / 2 ** g;
  };
  const lineas: string[] = [];
  const cajas: string[] = [];
  for (const [id, n] of sosa) {
    const g = generacionDe(n);
    const nodo = porId.get(id)!;
    const cx = x(g);
    const cy = y(n);
    for (const [rel, m] of [[nodo.padre, 2 * n], [nodo.madre, 2 * n + 1]] as const) {
      if (!rel || sosa.get(rel.personaId) !== m) continue;
      const px = x(g + 1);
      const py = y(m);
      const medio = cx + cajaW + (px - cx - cajaW) / 2;
      lineas.push(`<path d="M${cx + cajaW} ${cy} H${medio} V${py} H${px}" fill="none" ${estiloLinea(rel.nivel)}/>`);
    }
    const persona = c.datos.personas.find((p) => p.id === id)!;
    const nombre = nombreVisible(c, persona);
    const lugarN = g <= 3 ? ciudadDe(lugarNacimiento(c, nodo)?.lugar) : undefined;
    const vida = [aniosDeVida(c, nodo, persona), lugarN].filter(Boolean).join(" · ");
    const h = cajaH(g);
    const tam = g >= 4 ? 10.5 : g === 3 ? 12 : 14;
    const rama = ramaDe(n);
    const acento = rama === 0 ? "#b0703f" : rama === 1 ? "#5f7f6a" : "#2b2621";
    const unaLinea = g >= 4;
    const [l1, l2] = unaLinea ? [partirNombre(nombre, Math.floor(cajaW / (tam * 0.5)))[0]] : partirNombre(nombre, Math.floor(cajaW / (tam * 0.5)));
    const top = cy - h / 2;
    const filas = [l1, l2].filter(Boolean) as string[];
    const bloque = filas.length * tam * 1.1 + (vida ? tam : 0);
    let yy = cy - bloque / 2 + tam * 0.85;
    const textos = filas.map((t) => {
      const s = `<text x="${cx + 12}" y="${yy.toFixed(1)}" font-size="${tam}" class="caja-nombre">${esc(t)}</text>`;
      yy += tam * 1.1;
      return s;
    });
    if (vida) textos.push(`<text x="${cx + 12}" y="${(yy - tam * 0.15).toFixed(1)}" font-size="${tam * 0.78}" class="caja-fechas">${esc(vida)}</text>`);
    cajas.push(`<g class="caja${g === 0 ? " caja-raiz" : ""}"><rect x="${cx}" y="${top}" width="${cajaW}" height="${h}" rx="2"/><rect x="${cx}" y="${top}" width="3" height="${h}" style="fill:${acento};stroke:none"/>${textos.join("")}</g>`);
  }
  return `<svg class="arbol" viewBox="0 0 ${ANCHO} ${ALTO}" role="img" aria-label="Árbol de ascendencia">
${lineas.join("\n")}
${cajas.join("\n")}
</svg>`;
}

function leyendaLineas(): string {
  const item = (n: NivelEvidencia) =>
    `<span><svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" ${estiloLinea(n)}/></svg>${ETIQUETA_NIVEL[n]}</span>`;
  return `<div class="leyenda">${(["CONFIRMADO", "MUY_PROBABLE", "POSIBLE", "NO_VERIFICADO"] as const).map(item).join("")}<span class="leyenda-nota">El trazo de cada vínculo indica qué tan probado está.</span></div>`;
}

/* ---------- Fichas ---------- */

const FRASE: Partial<Record<Afirmacion["tipo"], string>> = {
  nacimiento: "Nació",
  bautismo: "Fue bautizad/a",
  matrimonio: "Se casó",
  defuncion: "Falleció",
  sepultura: "Fue sepultad/a",
  residencia: "Vivió",
  migracion: "Migró",
};

function fraseEvento(c: Contexto, a: Afirmacion): string {
  const fecha = fechaLegible(a.fecha);
  if (a.tipo === "ocupacion") return `Ocupación: ${esc(a.valor ?? "")}`;
  if (a.tipo === "otro") return esc(a.valor ?? "Otro dato");
  const sexo = c.datos.personas.find((p) => p.id === a.sujetoId)?.sexo;
  const verbo = (FRASE[a.tipo] ?? a.tipo).replace("/a", sexo === "F" ? "a" : sexo === "M" ? "o" : "o/a");
  const partes = [verbo];
  if (fecha) partes.push(/^\d{3,4}$/.test(fecha) ? `en ${fecha}` : /^\d/.test(fecha) ? `el ${fecha}` : fecha);
  if (a.lugar) partes.push(a.tipo === "migracion" ? `a ${a.lugar}` : `en ${a.lugar}`);
  if (a.valor && a.tipo !== "nacimiento") partes.push(`(${a.valor})`);
  return esc(partes.join(" "));
}

function fraseRelacion(c: Contexto, a: Afirmacion, personaId: string): string | undefined {
  const otro = (id?: string) => {
    const p = id ? c.datos.personas.find((x) => x.id === id) : undefined;
    return p ? esc(nombreVisible(c, p)) : "";
  };
  if (a.tipo === "padre_de" && a.objetoId === personaId) return `Su padre: ${otro(a.sujetoId)}`;
  if (a.tipo === "madre_de" && a.objetoId === personaId) return `Su madre: ${otro(a.sujetoId)}`;
  if (a.tipo === "conyuge_de" && (a.sujetoId === personaId || a.objetoId === personaId)) {
    return `Cónyuge: ${otro(a.sujetoId === personaId ? a.objetoId : a.sujetoId)}`;
  }
  return undefined;
}

function medallon(p: Persona, rama: number): string {
  const color = rama === 0 ? "#b0703f" : rama === 1 ? "#5f7f6a" : "#2b2621";
  return `<svg class="medallon" width="58" height="58" viewBox="0 0 58 58" aria-hidden="true">
<circle cx="29" cy="29" r="27.5" fill="#fffdf8" stroke="${color}" stroke-width="1.2"/>
<circle cx="29" cy="29" r="24" fill="none" stroke="${color}" stroke-width="0.5"/>
<text x="29" y="35.5" text-anchor="middle" font-size="19" fill="${color}" class="medallon-letras">${esc(iniciales(p))}</text>
</svg>`;
}

function ficha(c: Contexto, p: Persona, nodo: NodoArbol | undefined, numero: number | undefined): string {
  const privada = c.privadas.has(p.id);
  const nombre = esc(nombreVisible(c, p));
  const rama = numero ? ramaDe(numero) : -1;
  const etiqueta = numero && numero > 1 ? parentesco(numero) : numero === 1 ? "Quien recibe este dossier" : "";
  const lugarN = lugarNacimiento(c, nodo);
  const vida = [aniosDeVida(c, nodo, p), lugarBreve(lugarN?.lugar)].filter(Boolean).join(" · ");
  const cabecera = `<div class="ficha-cab">${medallon(p, rama)}<div>
  ${etiqueta ? `<p class="ficha-gen">${esc(etiqueta)}</p>` : ""}
  <h3>${nombre}</h3>
  ${vida ? `<p class="ficha-anios">${esc(vida)}</p>` : ""}
</div></div>`;
  if (privada) {
    return `<article class="ficha ficha-viva">${cabecera}
<p class="nota-privada">Persona viva: sus datos personales se omiten en este dossier.</p></article>`;
  }
  const propias = c.datos.afirmaciones
    .filter((a) => afirmacionVisible(c, a))
    .sort((a, b) => (anioAproximado(a.fecha) ?? 9999) - (anioAproximado(b.fecha) ?? 9999));
  const eventos = propias.filter((a) => a.sujetoId === p.id && !["padre_de", "madre_de", "conyuge_de"].includes(a.tipo));
  const relaciones = propias
    .map((a) => ({ a, frase: fraseRelacion(c, a, p.id) }))
    .filter((x): x is { a: Afirmacion; frase: string } => !!x.frase)
    .sort((x, y) => compararNivel(y.a.nivel, x.a.nivel));

  const filas = [
    ...eventos.map((a) => `<tr><td>${fraseEvento(c, a)}${referencias(c, a)}</td><td>${insignia(a.nivel)}</td></tr>`),
    ...relaciones.map(({ a, frase }) => `<tr><td>${frase}${referencias(c, a)}</td><td>${insignia(a.nivel)}</td></tr>`),
  ];
  const variantes = p.variantes.filter((v) => !v.startsWith("("));
  return `<article class="ficha">${cabecera}
${variantes.length ? `<p class="variantes">También escrito: ${variantes.map(esc).join(" · ")}</p>` : ""}
${filas.length ? `<table class="datos">${filas.join("\n")}</table>` : '<p class="vacio">Aún no hay datos documentados: es una de las próximas búsquedas.</p>'}
${p.notas ? `<p class="notas">${esc(p.notas).replace(/\n/g, "<br>")}</p>` : ""}
</article>`;
}


/* ---------- Lugares ---------- */

interface LugarNacimiento {
  lugar: string;
  nivel: NivelEvidencia;
  esBautismo: boolean;
}

/** Lugar de nacimiento (o de bautismo) visible de una persona fallecida. */
function lugarNacimiento(c: Contexto, n: NodoArbol | undefined): LugarNacimiento | undefined {
  if (!n?.nacimiento?.lugar || c.privadas.has(n.personaId)) return undefined;
  const a = c.datos.afirmaciones.find((x) => x.id === n.nacimiento!.afirmacionId);
  if (a && !afirmacionVisible(c, a)) return undefined;
  return { lugar: n.nacimiento.lugar, nivel: n.nacimiento.nivel, esBautismo: a?.tipo === "bautismo" };
}

function capituloLugares(c: Contexto, numero: string, sosa: Map<string, number>, nodoDe: Map<string, NodoArbol>): string {
  const persona = (id: string) => c.datos.personas.find((p) => p.id === id)!;
  const porNumero = new Map([...sosa].map(([id, n]) => [n, id]));
  const filas = [...sosa.entries()]
    .sort((a, b) => a[1] - b[1])
    .filter(([id, n]) => n > 1 && !c.privadas.has(id))
    .map(([id, n]) => ({ id, n, ln: lugarNacimiento(c, nodoDe.get(id)) }));
  const conLugar = filas.filter((f) => f.ln);

  // Migraciones registradas explícitamente y menciones de nacionalidad.
  const explicitas = c.datos.afirmaciones.filter(
    (a) => a.tipo === "migracion" && !c.privadas.has(a.sujetoId) && afirmacionVisible(c, a),
  );
  const nacionalidades = c.datos.afirmaciones.filter(
    (a) => a.tipo === "otro" && /nacionalidad|naturaliz|ciudadan/i.test(a.valor ?? "") && !c.privadas.has(a.sujetoId) && afirmacionVisible(c, a),
  );
  if (conLugar.length === 0 && explicitas.length === 0 && nacionalidades.length === 0) return "";

  // Países de origen.
  const porPais = new Map<string, typeof conLugar>();
  for (const f of conLugar) {
    const pais = paisDe(f.ln!.lugar) ?? "País por precisar";
    porPais.set(pais, [...(porPais.get(pais) ?? []), f]);
  }
  const paises = [...porPais.entries()].sort((a, b) => b[1].length - a[1].length);
  const maximo = Math.max(1, ...paises.map(([, l]) => l.length));
  const sinDato = filas.length - conLugar.length;
  const nombreCorto = (id: string) => esc(nombreVisible(c, persona(id)));

  const paisesHTML = paises
    .map(
      ([pais, lista]) => `<div class="pais">
  <div class="pais-cab"><span class="pais-nombre">${esc(pais)}</span><span class="pais-num">${lista.length}</span></div>
  <div class="pais-barra"><span style="width:${((lista.length / maximo) * 100).toFixed(0)}%"></span></div>
  <p class="pais-personas">${lista.map((f) => `${nombreCorto(f.id)} <span class="sub">(${esc(ciudadDe(f.ln!.lugar) ?? "")})</span>`).join(" · ")}</p>
</div>`,
    )
    .join("\n");

  const tabla = filas
    .map(
      (f) => `<tr><td><strong>${nombreCorto(f.id)}</strong><br><span class="sub">${esc(parentesco(f.n))}</span></td><td>${f.ln ? `${esc(f.ln.lugar)}${f.ln.esBautismo ? ' <span class="sub">(lugar de bautismo)</span>' : ""}` : '<span class="sub">Por descubrir</span>'}</td><td>${f.ln ? insignia(f.ln.nivel) : ""}</td></tr>`,
    )
    .join("\n");

  // Movimientos entre generaciones (solo entre personas fallecidas).
  const movimientos: string[] = [];
  for (const f of conLugar) {
    const hijoId = porNumero.get(Math.floor(f.n / 2));
    if (!hijoId || c.privadas.has(hijoId)) continue;
    const lh = lugarNacimiento(c, nodoDe.get(hijoId));
    const tipo = compararLugares(f.ln!.lugar, lh?.lugar);
    if (!tipo || !lh) continue;
    const hijo = persona(hijoId);
    const nivelMov = compararNivel(f.ln!.nivel, lh.nivel) <= 0 ? f.ln!.nivel : lh.nivel;
    movimientos.push(`<li class="mov mov-${tipo}"><span class="mov-tipo">${tipo === "entre_paises" ? "Entre países" : "Dentro del país"}</span>
<span class="mov-ruta">${esc(lugarBreve(f.ln!.lugar))} <span class="flecha">→</span> ${esc(lugarBreve(lh.lugar))}</span>
<span class="mov-texto">${nombreCorto(f.id)} ${f.ln!.esBautismo ? (persona(f.id).sexo === "F" ? "fue bautizada en" : "fue bautizado en") : "nació en"} ${esc(ciudadDe(f.ln!.lugar))}; ${hijo.sexo === "F" ? "su hija" : hijo.sexo === "M" ? "su hijo" : "su descendiente"} ${nombreCorto(hijoId)}, en ${esc(ciudadDe(lh.lugar))}. ${insignia(nivelMov)}</span></li>`);
  }
  for (const a of explicitas) {
    movimientos.push(`<li class="mov mov-registrada"><span class="mov-tipo">Migración registrada</span>
<span class="mov-texto">${nombreCorto(a.sujetoId)}: ${fraseEvento(c, a)}${referencias(c, a)} ${insignia(a.nivel)}</span></li>`);
  }

  // Ascendencia de otros países: posibles vías de nacionalidad.
  const referencia = paises.find(([p]) => p !== "País por precisar")?.[0];
  const extranjeros = paises.filter(([p]) => p !== referencia && p !== "País por precisar");
  const nacionalidadHTML =
    extranjeros.length || nacionalidades.length
      ? `<h3 class="h3-sec">Ascendencia de otros países</h3>
<p class="nota-nacionalidad">Algunos países reconocen la nacionalidad a descendientes de sus ciudadanos. Que exista un antepasado nacido allí <strong>no basta</strong>: cada país pone sus propias condiciones (cuántas generaciones, fechas, si hubo naturalización) y casi siempre pide partidas certificadas de cada generación. Esto es una pista para consultar con el consulado, no una conclusión.</p>
<div class="tarjetas">${extranjeros
          .map(
            ([pais, lista]) => `<div class="tarjeta tarjeta-pais"><p class="tarjeta-titulo">${esc(pais)}</p>${lista
              .map((f) => `<p>${nombreCorto(f.id)} <span class="sub">· ${esc(parentesco(f.n).toLowerCase())} · ${esc(f.ln!.lugar)}</span> ${insignia(f.ln!.nivel)}</p>`)
              .join("")}<p class="sub">Para avanzar: ${lista.some((f) => f.ln!.nivel !== "CONFIRMADO") ? "primero, conseguir la partida de nacimiento o bautismo en " + esc(pais) + "; luego, " : ""}las partidas que unan cada generación hasta hoy.</p></div>`,
          )
          .join("")}${nacionalidades
          .map((a) => `<div class="tarjeta"><p>${nombreCorto(a.sujetoId)}: ${esc(a.valor)}${referencias(c, a)} ${insignia(a.nivel)}</p></div>`)
          .join("")}</div>`
      : "";

  return `<section class="pagina">
${cabeceraCapitulo(numero, "De dónde venimos", "Dónde nació cada antepasado y cómo se movió la familia de una generación a otra.")}
${paises.length ? `<h3 class="h3-sec">Lugares de origen</h3><div class="paises">${paisesHTML}</div>${sinDato ? `<p class="sub">De ${sinDato === 1 ? "un antepasado" : `${sinDato} antepasados`} todavía no se sabe dónde nació.</p>` : ""}` : ""}
${movimientos.length ? `<h3 class="h3-sec">Movimientos entre generaciones</h3><ul class="movimientos">${movimientos.join("\n")}</ul>` : ""}
${nacionalidadHTML}
<h3 class="h3-sec">Dónde nació cada uno</h3>
<table class="lugares">${tabla}</table>
</section>`;
}

/* ---------- Línea de tiempo ---------- */

function lineaDeTiempo(c: Contexto, numero: string): string {
  const eventos = c.datos.afirmaciones
    .filter(
      (a) =>
        ["nacimiento", "bautismo", "matrimonio", "defuncion", "sepultura", "migracion"].includes(a.tipo) &&
        !c.privadas.has(a.sujetoId) &&
        a.nivel !== "CONTRADICHO" &&
        afirmacionVisible(c, a) &&
        anioAproximado(a.fecha) !== undefined,
    )
    .sort((a, b) => anioAproximado(a.fecha)! - anioAproximado(b.fecha)!);
  if (eventos.length === 0) return "";
  let decadaAnterior: number | undefined;
  const items = eventos.map((a) => {
    const p = c.datos.personas.find((x) => x.id === a.sujetoId)!;
    const decada = Math.floor(anioAproximado(a.fecha)! / 10) * 10;
    const marca = decada !== decadaAnterior ? `<li class="tl-decada"><span>Década de ${decada}</span></li>` : "";
    decadaAnterior = decada;
    return `${marca}<li><span class="tl-anio">${esc(anioCorto(a.fecha))}</span><span class="tl-texto"><strong>${esc(nombreVisible(c, p))}</strong><br>${fraseEvento(c, a)}${referencias(c, a)} ${insignia(a.nivel)}</span></li>`;
  });
  return `<section class="pagina">
${cabeceraCapitulo(numero, "Línea de tiempo", "Los hechos fechados de la familia, en orden. Los que aún están por verificar llevan su marca.")}
<ol class="tl">${items.join("\n")}</ol>
</section>`;
}

/* ---------- Documento ---------- */

const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

function cadenaCSS(texto: string): string {
  return `"${texto.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\n\r<>]/g, " ")}"`;
}

export function generarDossier(datos: DatosExpediente, opciones: OpcionesDossier = {}): string {
  const terminos = (opciones.excluirTextos ?? []).map((t) => t.toLowerCase()).filter(Boolean);
  const menciona = (...textos: (string | undefined)[]) => terminos.some((t) => textos.some((x) => x?.toLowerCase().includes(t)));
  if (terminos.length) {
    datos = {
      ...datos,
      afirmaciones: datos.afirmaciones.filter((a) => !menciona(a.lugar, a.valor)),
      hipotesis: datos.hipotesis.filter((h) => !menciona(h.descripcion, h.evidenciaParaConfirmar, h.evidenciaParaDescartar)),
      contradicciones: datos.contradicciones.filter((x) => !menciona(x.descripcion, x.explicacionPosible)),
      pendientes: datos.pendientes.filter((x) => !menciona(x.descripcion, x.detalle)),
      limites: datos.limites.filter((x) => !menciona(x)),
      fuentes: datos.fuentes.filter((f) => !menciona(f.titulo, f.observaciones, f.signatura)),
      personas: datos.personas.map((p) => (menciona(p.notas) ? { ...p, notas: undefined } : p)),
    };
  }
  const excluidas = new Set(opciones.excluirFuentes ?? []);
  const fuentesVisibles = new Map(
    datos.fuentes.filter((f) => !f.reservada && !excluidas.has(f.id)).map((f) => [f.id, f]),
  );
  const privadas = new Set(datos.personas.filter((p) => seTrataComoViva(p, datos)).map((p) => p.id));
  const c: Contexto = {
    datos,
    privadas,
    ocultarVivos: opciones.ocultarVivos ?? false,
    numeroFuente: new Map(),
    fuentesVisibles,
  };

  const maxGen = opciones.maxGeneraciones ?? 4;
  const arbol = construirArbol(datos, datos.raizId, maxGen, { incluirNoRespaldadas: true });
  const sosa = numerosSosa(arbol.nodos, maxGen);
  const nodoDe = new Map(arbol.nodos.map((n) => [n.personaId, n]));
  const persona = (id: string) => datos.personas.find((p) => p.id === id)!;

  // Orden de las fichas: la raíz, luego por número de Sosa (padres, abuelos...).
  const enArbol = [...sosa.entries()].sort((a, b) => a[1] - b[1]);
  const sinSosa = arbol.nodos.filter((n) => !sosa.has(n.personaId)).map((n) => n.personaId);
  const ordenPersonas = [...enArbol.map(([id]) => id), ...sinSosa];

  // Numerar fuentes en orden de aparición en las fichas.
  for (const id of ordenPersonas) {
    if (privadas.has(id)) continue;
    for (const a of datos.afirmaciones) {
      if (a.sujetoId !== id && a.objetoId !== id) continue;
      for (const x of citasVisibles(c, a)) if (!c.numeroFuente.has(x.fuenteId)) c.numeroFuente.set(x.fuenteId, c.numeroFuente.size + 1);
    }
  }
  for (const f of fuentesVisibles.values()) if (!c.numeroFuente.has(f.id)) c.numeroFuente.set(f.id, c.numeroFuente.size + 1);

  const raiz = datos.personas.find((p) => p.id === datos.raizId);
  const titulo = opciones.titulo ?? datos.titulo;
  const hoy = opciones.fecha ?? new Date();
  const fechaHoy = `${MESES_LARGOS[hoy.getMonth()]} de ${hoy.getFullYear()}`;

  // Resumen: cuántos datos hay en cada nivel (sin vivos ni reservados).
  const visibles = datos.afirmaciones.filter((a) => afirmacionVisible(c, a) && !privadas.has(a.sujetoId));
  const conteo = (n: NivelEvidencia) => visibles.filter((a) => a.nivel === n).length;
  const antepasados = enArbol.filter(([id, n]) => n > 1 && !privadas.has(id)).length;
  const generaciones = Math.max(0, ...enArbol.map(([, n]) => generacionDe(n))) + 1;
  const apellidos = [
    ...new Set(
      enArbol
        .filter(([, n]) => n >= 2 && n <= 7)
        .map(([id]) => persona(id).apellidoPaterno)
        .filter((a) => a && !a.startsWith("(")),
    ),
  ];

  const ficha1 = (id: string) => ficha(c, persona(id), nodoDe.get(id), sosa.get(id));
  const fichaRaiz = enArbol.filter(([, n]) => n === 1).map(([id]) => ficha1(id));
  const fichasRama = (r: number) => enArbol.filter(([, n]) => n > 1 && ramaDe(n) === r).map(([id]) => ficha1(id));
  const paterna = fichasRama(0);
  const materna = fichasRama(1);
  const fuera = datos.personas.filter((p) => !sosa.has(p.id) && !privadas.has(p.id));

  const fuentesHTML = [...c.numeroFuente.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([id, n]) => {
      const f = fuentesVisibles.get(id)!;
      const detalle = [f.institucion, f.archivo, f.localidad, f.pais, fechaLegible(f.fechaDocumento), f.signatura].filter(Boolean).map((x) => esc(x));
      return `<li><span class="fuente-num">${n}</span><div><strong>${esc(f.titulo)}</strong>${detalle.length ? `. ${detalle.join(", ")}` : ""}.<br><span class="fuente-tipo">${esc(etiquetaFormato(f))}</span>${f.url ? ` <span class="url">${esc(f.url)}</span>` : ""}</div></li>`;
    });

  const hipotesis = datos.hipotesis.filter((h) => h.estado === "abierta" && !h.personasIds.every((id) => privadas.has(id)));
  const pendientes = datos.pendientes
    .filter((p) => p.tipo !== "busqueda_agente")
    .sort((a, b) => ["alta", "media", "baja"].indexOf(a.prioridad) - ["alta", "media", "baja"].indexOf(b.prioridad));
  const hayFaltantes = hipotesis.length > 0 || datos.contradicciones.length > 0 || pendientes.length > 0;

  // Capítulos, para numerarlos y armar el índice.
  const capitulos = ["Sobre esta investigación", "El árbol"];
  const tieneLugares = capituloLugares(c, "", sosa, nodoDe) !== "";
  if (tieneLugares) capitulos.push("De dónde venimos");
  capitulos.push("Las personas");
  const tieneLinea = lineaDeTiempo(c, "") !== "";
  if (tieneLinea) capitulos.push("Línea de tiempo");
  if (hayFaltantes) capitulos.push("Lo que falta descubrir");
  capitulos.push("Fuentes");
  const num = (t: string) => ROMANOS[capitulos.indexOf(t)]!;

  const niveles = ["CONFIRMADO", "MUY_PROBABLE", "POSIBLE", "NO_VERIFICADO", "CONTRADICHO"] as const;
  const total = niveles.reduce((s, n) => s + conteo(n), 0) || 1;
  const barra = niveles
    .filter((n) => conteo(n) > 0)
    .map((n) => `<span class="barra-${n.toLowerCase()}" style="flex:${conteo(n)}" title="${ETIQUETA_NIVEL[n]}"></span>`)
    .join("");

  const css = CSS.replace("__PIE__", cadenaCSS(titulo));

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${esc(titulo)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Cormorant+SC:wght@500&family=Source+Sans+3:wght@400;600&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body>

<section class="portada">
  ${esquinas("#c8a464")}
  <div class="portada-contenido">
    <p class="portada-sup">Historia de una familia</p>
    ${emblema(150, "#c8a464")}
    <h1>${esc(titulo)}</h1>
    ${opciones.subtitulo ? `<p class="portada-sub">${esc(opciones.subtitulo)}</p>` : ""}
    ${fleuron("#c8a464")}
    ${apellidos.length ? `<p class="portada-apellidos">${apellidos.map(esc).join('<span class="punto">·</span>')}</p>` : ""}
  </div>
  <p class="portada-pie">${raiz ? `Investigación preparada para ${esc(nombreVisible(c, raiz))}<br>` : ""}${esc(fechaHoy)}</p>
</section>

${opciones.dedicatoria ? `<section class="dedicatoria">
  <div>${fleuron()}<p>${esc(opciones.dedicatoria)}</p>${fleuron()}</div>
</section>` : ""}

<section class="pagina indice">
  <p class="cap-num">Contenido</p>
  <ol>${capitulos.map((t, i) => `<li><span class="indice-num">${ROMANOS[i]}</span><span class="indice-titulo">${esc(t)}</span></li>`).join("")}</ol>
  <div class="indice-cifras">
    <div><span>${antepasados}</span>${antepasados === 1 ? "antepasado" : "antepasados"}</div>
    <div><span>${generaciones}</span>${generaciones === 1 ? "generación" : "generaciones"}</div>
    <div><span>${c.numeroFuente.size}</span>${c.numeroFuente.size === 1 ? "fuente" : "fuentes"}</div>
  </div>
</section>

<section class="pagina">
  ${cabeceraCapitulo(num("Sobre esta investigación"), "Sobre esta investigación", `Este dossier reúne lo que hoy se sabe de ${antepasados === 1 ? "un antepasado" : `${antepasados} antepasados`} y, sobre todo, cómo se sabe. Cada dato lleva su fuente y un nivel de confianza, para distinguir lo que prueban los documentos de lo que todavía es una pista.`)}
  <h3 class="h3-sec">Qué tan probado está</h3>
  <div class="barra">${barra}</div>
  <div class="cifras">
    ${(["CONFIRMADO", "MUY_PROBABLE", "POSIBLE", "NO_VERIFICADO"] as const)
      .map((n) => `<div class="cifra cifra-${n.toLowerCase()}"><span class="cifra-num">${conteo(n)}</span>${insignia(n)}<p>${EXPLICACION_NIVEL[n]}</p></div>`)
      .join("\n    ")}
  </div>
  ${conteo("CONTRADICHO") || datos.contradicciones.length ? `<p class="aviso">Hay ${datos.contradicciones.length === 1 ? "una contradicción" : `${datos.contradicciones.length} contradicciones`} entre fuentes. No se resolvieron en silencio: se explican en el capítulo «Lo que falta descubrir».</p>` : ""}
  <h3 class="h3-sec">Cómo leerlo</h3>
  <div class="como-leer">
    <p><strong>Las referencias.</strong> Los números pequeños junto a cada dato<sup class="ref">1</sup> remiten a la lista de fuentes del final.</p>
    <p><strong>Las pistas.</strong> Los árboles publicados por terceros y los recuerdos familiares se usan para orientar la búsqueda, nunca como prueba.</p>
    <p><strong>La privacidad.</strong> Las personas vivas aparecen solo con su nombre, sin fechas ni lugares.</p>
    <p><strong>Las dos ramas.</strong> <span class="punto-rama rama-p"></span>Rama paterna &nbsp; <span class="punto-rama rama-m"></span>Rama materna</p>
  </div>
  <p class="total-datos">${total === 1 && visibles.length === 0 ? "" : `${visibles.length} datos registrados en total.`}</p>
</section>

<section class="pagina pagina-horizontal">
  ${cabeceraCapitulo(num("El árbol"), "El árbol")}
  ${abanicoSVG(c, arbol.nodos, sosa, maxGen)}
  ${leyendaLineas()}
</section>

<section class="pagina pagina-horizontal">
  <h3 class="h3-pagina">Árbol de ascendencia</h3>
  ${pedigriSVG(c, arbol.nodos, sosa)}
  ${leyendaLineas()}
</section>

${tieneLugares ? capituloLugares(c, num("De dónde venimos"), sosa, nodoDe) : ""}

<section class="pagina">
  ${cabeceraCapitulo(num("Las personas"), "Las personas", "Una ficha por persona, con cada dato encontrado, su nivel de confianza y la fuente que lo respalda.")}
  ${fichaRaiz.join("\n")}
  ${paterna.length ? `<h3 class="rama rama-paterna">Rama paterna</h3>${paterna.join("\n")}` : ""}
  ${materna.length ? `<h3 class="rama rama-materna">Rama materna</h3>${materna.join("\n")}` : ""}
  ${fuera.length ? `<h3 class="rama">Otros parientes</h3>${fuera.map((p) => ficha(c, p, nodoDe.get(p.id), undefined)).join("\n")}` : ""}
</section>

${tieneLinea ? lineaDeTiempo(c, num("Línea de tiempo")) : ""}

${hayFaltantes ? `<section class="pagina">
  ${cabeceraCapitulo(num("Lo que falta descubrir"), "Lo que falta descubrir", "Toda historia familiar queda abierta. Esto es lo que todavía no se sabe y por dónde seguir.")}
  ${datos.contradicciones.length ? `<h3 class="h3-sec">Contradicciones</h3><div class="tarjetas">${datos.contradicciones.map((x) => `<div class="tarjeta tarjeta-contradiccion"><p>${esc(x.descripcion)}</p>${x.explicacionPosible ? `<p class="sub">Posible explicación: ${esc(x.explicacionPosible)}</p>` : ""}</div>`).join("")}</div>` : ""}
  ${hipotesis.length ? `<h3 class="h3-sec">Hipótesis abiertas</h3><div class="tarjetas">${hipotesis.map((h) => `<div class="tarjeta"><p>${esc(h.descripcion)}</p><p class="sub"><strong>Se confirmaría con:</strong> ${esc(h.evidenciaParaConfirmar)}</p><p class="sub"><strong>Se descartaría si:</strong> ${esc(h.evidenciaParaDescartar)}</p></div>`).join("")}</div>` : ""}
  ${pendientes.length ? `<h3 class="h3-sec">Próximos pasos</h3><ol class="pasos">${pendientes.map((p) => `<li><span class="prioridad prioridad-${p.prioridad}">${p.prioridad === "alta" ? "Prioridad alta" : p.prioridad === "media" ? "Prioridad media" : "Cuando se pueda"}</span>${esc(p.descripcion)}${p.detalle ? `<br><span class="sub">${esc(p.detalle)}</span>` : ""}</li>`).join("")}</ol>` : ""}
</section>` : ""}

<section class="pagina">
  ${cabeceraCapitulo(num("Fuentes"), "Fuentes")}
  <ol class="fuentes">${fuentesHTML.join("\n")}</ol>
  ${datos.limites.length ? `<h3 class="h3-sec">Límites de la investigación</h3><ul class="limites">${datos.limites.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
</section>

<section class="colofon">
  <div>
    ${emblema(70, "#9a8a72")}
    <p>Este dossier se preparó con Originario en ${esc(fechaHoy)}.</p>
    <p class="sub">Cada dato puede revisarse en sus fuentes. Si encuentras un documento nuevo, la historia puede seguir creciendo.</p>
  </div>
</section>

</body>
</html>
`;
}

function etiquetaFormato(f: Fuente): string {
  const formato = {
    original: "Documento original",
    imagen_de_original: "Imagen del documento original",
    copia_certificada: "Copia certificada",
    transcripcion: "Transcripción",
    indice: "Índice",
    resumen: "Resumen",
    ficha_catalogo: "Ficha de catálogo",
  }[f.formato];
  if (f.categoria === "arbol_publico") return "Árbol publicado por terceros (pista)";
  if (f.categoria === "testimonio") return "Testimonio familiar (pista)";
  return formato;
}

const CSS = `
:root{--papel:#f7f1e6;--tinta:#2a2420;--suave:#6b6157;--gris:#a39a8f;--linea:#e2d7c5;--acento:#9a4a2f;--oro:#b08d4c;--verde:#3f6b4e;--azul:#3d5a80;--ambar:#a8741a;--pat:#b0703f;--mat:#5f7f6a;--portada:#1e3530}
@page{size:A4;margin:24mm 22mm 22mm;background:#f7f1e6;
  @bottom-left{content:__PIE__;font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;font-size:9pt;color:#8a7f72}
  @bottom-right{content:counter(page);font-family:"Cormorant Garamond",Georgia,serif;font-size:10pt;color:#9a4a2f}}
@page portada{margin:0;background:#1e3530;@bottom-left{content:none}@bottom-right{content:none}}
@page limpia{@bottom-left{content:none}@bottom-right{content:none}}
@page horizontal{size:A4 landscape;margin:14mm 18mm 18mm}
*{box-sizing:border-box}
html{background:#ddd5c8}
body{margin:0;font-family:"Source Sans 3","Segoe UI",system-ui,sans-serif;font-size:10.5pt;line-height:1.5;color:var(--tinta);-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1,h2,h3{font-family:"Cormorant Garamond",Georgia,"Times New Roman",serif;font-weight:500;line-height:1.15;margin:0}
section{break-after:page}
.pagina-horizontal{page:horizontal}
@media screen{
  section{background:var(--papel);max-width:210mm;margin:18px auto;padding:24mm 22mm;box-shadow:0 2px 12px rgba(40,30,20,.18)}
  .pagina-horizontal{max-width:297mm;padding:14mm 18mm}
  .portada,.dedicatoria,.colofon{height:297mm}
  .portada{padding:0}
}

/* Portada */
.portada{page:portada;position:relative;height:296.5mm;overflow:hidden;background:var(--portada);color:#f3ead8;display:flex;flex-direction:column;align-items:center;text-align:center}
.marco{position:absolute;inset:0;width:100%;height:100%}
.portada-contenido{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 34mm;position:relative}
.portada-sup{font-family:"Cormorant SC","Cormorant Garamond",serif;letter-spacing:.38em;font-size:10.5pt;color:#c8a464;margin:0 0 22pt;text-transform:lowercase}
.portada .emblema{margin:0 0 24pt}
.portada h1{font-size:42pt;font-weight:500;color:#f6eedd;letter-spacing:.01em;margin:0 0 16pt}
.portada-sub{font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;font-size:16pt;color:#d9ccb2;margin:-6pt 0 16pt}
.portada-apellidos{font-family:"Cormorant SC","Cormorant Garamond",serif;font-size:15pt;letter-spacing:.14em;color:#c8a464;margin:14pt 0 0;text-transform:lowercase}
.portada-apellidos .punto{margin:0 .7em;opacity:.7}
.portada-pie{position:relative;margin:0 0 30mm;font-size:9.5pt;letter-spacing:.06em;color:#bfb196}

/* Dedicatoria, índice y colofón */
.dedicatoria,.colofon{page:limpia;height:245mm;display:flex;align-items:center;justify-content:center;text-align:center}
.dedicatoria p{font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;font-size:22pt;line-height:1.4;max-width:120mm;margin:18pt auto;color:var(--tinta)}
.fleuron{display:block;margin:10pt auto;color:var(--oro)}
.indice{page:limpia}
.indice ol{list-style:none;padding:0;margin:26pt 0 0}
.indice li{display:flex;align-items:baseline;gap:16pt;padding:11pt 0;border-bottom:1px solid var(--linea);font-family:"Cormorant Garamond",Georgia,serif;font-size:19pt}
.indice-num{min-width:34pt;color:var(--acento);font-size:14pt;letter-spacing:.06em}
.indice-cifras{display:flex;gap:0;margin-top:40pt;border-top:1.5px solid var(--tinta)}
.indice-cifras div{flex:1;padding:12pt 0 0;font-size:9pt;letter-spacing:.14em;text-transform:uppercase;color:var(--suave)}
.indice-cifras span{display:block;font-family:"Cormorant Garamond",Georgia,serif;font-size:34pt;letter-spacing:0;color:var(--tinta);line-height:1.1}
.colofon .emblema{display:block;margin:0 auto 14pt}
.colofon p{font-family:"Cormorant Garamond",Georgia,serif;font-size:13pt;margin:4pt 0;color:var(--suave)}
.colofon .sub{font-size:11pt;font-style:italic;max-width:110mm;margin:6pt auto}

/* Capítulos */
.capitulo{text-align:center;margin:0 0 20pt}
.cap-num{font-family:"Cormorant SC","Cormorant Garamond",serif;font-size:11pt;letter-spacing:.3em;color:var(--acento);margin:0 0 6pt;text-transform:lowercase}
.indice .cap-num{text-align:left}
.capitulo h2{font-size:32pt}
.capitulo .fleuron{margin:10pt auto 0}
.entrada{font-family:"Cormorant Garamond",Georgia,serif;font-size:14pt;line-height:1.5;color:#463d35;max-width:140mm;margin:14pt auto 0;text-align:center}
.pagina-horizontal .capitulo{margin-bottom:4pt}
.pagina-horizontal .capitulo h2{font-size:24pt}
.h3-sec{font-size:17pt;margin:20pt 0 8pt;padding-bottom:4pt;border-bottom:1px solid var(--linea);break-after:avoid}
.h3-pagina{font-size:20pt;text-align:center;margin:0 0 6pt}
.sub{font-size:9pt;color:var(--suave)}

/* Niveles */
.nivel{display:inline-block;font-size:7pt;font-weight:600;letter-spacing:.08em;text-transform:uppercase;padding:1.5pt 7pt;border-radius:9pt;white-space:nowrap;vertical-align:1pt}
.nivel-confirmado{background:var(--verde);color:#fff}
.nivel-muy_probable{background:var(--azul);color:#fff}
.nivel-posible{border:1px solid var(--ambar);color:var(--ambar)}
.nivel-no_verificado{border:1px dashed var(--gris);color:var(--suave)}
.nivel-contradicho{background:var(--acento);color:#fff}
.barra{display:flex;height:10pt;border-radius:5pt;overflow:hidden;margin:4pt 0 14pt;background:var(--linea)}
.barra span{display:block}
.barra-confirmado{background:var(--verde)}.barra-muy_probable{background:var(--azul)}.barra-posible{background:var(--ambar)}.barra-no_verificado{background:#cfc5b6}.barra-contradicho{background:var(--acento)}
.cifras{display:grid;grid-template-columns:repeat(4,1fr);gap:12pt}
.cifra{border-top:2px solid var(--tinta);padding-top:8pt}
.cifra-num{display:block;font-family:"Cormorant Garamond",Georgia,serif;font-size:32pt;line-height:1;margin-bottom:4pt}
.cifra p{font-size:8.5pt;color:var(--suave);margin:6pt 0 0;line-height:1.4}
.aviso{margin:16pt 0 0;padding:9pt 12pt;border-left:3px solid var(--acento);background:#f1e5d8;font-size:9.5pt}
.como-leer{display:grid;grid-template-columns:1fr 1fr;gap:4pt 18pt}
.como-leer p{font-size:9.5pt;margin:4pt 0;color:#463d35}
.punto-rama{display:inline-block;width:8pt;height:8pt;border-radius:50%;vertical-align:0;margin-right:3pt}
.rama-p{background:var(--pat)}.rama-m{background:var(--mat)}
.total-datos{font-size:8.5pt;color:var(--gris);margin-top:14pt}

/* Árboles */
svg.abanico{width:100%;height:auto;display:block;margin:0 auto}
@media print{svg.abanico{height:138mm}svg.arbol{height:150mm}}
.abanico-pieza{stroke:#fffaf1;stroke-width:1.5}
.abanico-vacio{fill:none;stroke:#cdbfa9;stroke-width:.8;stroke-dasharray:3 3}
.abanico-raiz{fill:var(--portada)}
.abanico-raiz-texto{font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;fill:#f3ead8}
.abanico-nombre{font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;fill:var(--tinta)}
.abanico-anios{font-family:"Source Sans 3",system-ui,sans-serif;fill:var(--suave)}
.abanico-rama{font-family:"Cormorant SC","Cormorant Garamond",serif;font-size:13px;letter-spacing:.2em;fill:var(--suave);text-transform:lowercase}
svg.arbol{width:100%;height:auto;display:block;margin:0 0 6pt}
.caja rect{fill:#fffdf8;stroke:var(--linea);stroke-width:1}
.caja-raiz rect{stroke:var(--tinta);stroke-width:1.4}
.caja-nombre{font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;fill:var(--tinta)}
.caja-fechas{font-family:"Source Sans 3",system-ui,sans-serif;fill:var(--suave)}
.leyenda{display:flex;flex-wrap:wrap;justify-content:center;gap:6pt 18pt;font-size:8.5pt;color:var(--suave);margin-top:4pt}
.leyenda span{display:inline-flex;align-items:center;gap:6pt}
.leyenda-nota{font-style:italic}

/* Fichas */
h3.rama{font-family:"Cormorant SC","Cormorant Garamond",serif;font-size:14pt;letter-spacing:.24em;text-transform:lowercase;text-align:center;margin:26pt 0 6pt;padding:6pt 0;border-top:1px solid var(--linea);border-bottom:1px solid var(--linea);break-after:avoid}
h3.rama-paterna{color:var(--pat)}h3.rama-materna{color:var(--mat)}
.ficha{break-inside:avoid;padding:14pt 0 12pt;border-bottom:1px solid var(--linea)}
.ficha:last-child{border-bottom:0}
.ficha-cab{display:flex;align-items:center;gap:14pt;margin-bottom:6pt}
.medallon{flex:none}
.medallon-letras{font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;letter-spacing:.04em}
.ficha h3{font-size:20pt;margin:0}
.ficha-gen{margin:0 0 1pt;font-size:7.5pt;letter-spacing:.22em;text-transform:uppercase;color:var(--acento)}
.ficha-anios{margin:1pt 0 0;font-family:"Cormorant Garamond",Georgia,serif;font-size:13pt;color:var(--suave);letter-spacing:.04em}
.variantes,.notas{font-size:9pt;color:var(--suave);margin:2pt 0 6pt 72pt}
.notas{font-style:italic}
.nota-privada,.vacio{font-size:9.5pt;color:var(--suave);font-style:italic;margin:2pt 0 0 72pt}
table.datos{width:calc(100% - 72pt);margin-left:72pt;border-collapse:collapse}
table.datos td{padding:4pt 0;border-top:1px dotted #d8ccb8;vertical-align:baseline;font-size:10pt}
table.datos tr:first-child td{border-top:0}
table.datos td:last-child{text-align:right;width:1%;padding-left:12pt}
sup.ref{font-size:7pt;color:var(--acento);margin-left:2pt;font-weight:600}

/* Línea de tiempo */
ol.tl{list-style:none;margin:0 auto;padding:0;max-width:150mm;position:relative}
ol.tl::before{content:"";position:absolute;left:74pt;top:0;bottom:0;border-left:1px solid var(--linea)}
ol.tl li{display:flex;gap:22pt;padding:6pt 0;position:relative;break-inside:avoid}
ol.tl li:not(.tl-decada)::before{content:"";position:absolute;left:71pt;top:12pt;width:7pt;height:7pt;border-radius:50%;background:var(--papel);border:1.5px solid var(--acento)}
.tl-decada{padding:14pt 0 4pt !important}
.tl-decada span{font-family:"Cormorant SC","Cormorant Garamond",serif;letter-spacing:.2em;font-size:10pt;color:var(--oro);text-transform:lowercase;background:var(--papel);position:relative;padding-right:8pt}
.tl-anio{font-family:"Cormorant Garamond",Georgia,serif;font-size:15pt;min-width:60pt;text-align:right;line-height:1.2}
.tl-texto{font-size:10pt}
.tl-texto strong{font-family:"Cormorant Garamond",Georgia,serif;font-size:12.5pt}

/* Lo que falta */
.tarjetas{display:grid;gap:10pt}
.tarjeta{background:#fffdf8;border:1px solid var(--linea);border-left:3px solid var(--oro);padding:10pt 14pt;break-inside:avoid}
.tarjeta p{margin:0 0 4pt}
.tarjeta-contradiccion{border-left-color:var(--acento)}
ol.pasos{list-style:none;padding:0;counter-reset:paso}
ol.pasos li{counter-increment:paso;position:relative;padding:8pt 0 8pt 34pt;border-bottom:1px dotted var(--linea);break-inside:avoid}
ol.pasos li::before{content:counter(paso);position:absolute;left:0;top:6pt;width:22pt;height:22pt;border-radius:50%;border:1px solid var(--oro);text-align:center;line-height:21pt;font-family:"Cormorant Garamond",Georgia,serif;font-size:13pt;color:var(--acento)}
.prioridad{display:block;font-size:7.5pt;letter-spacing:.14em;text-transform:uppercase;color:var(--suave)}
.prioridad-alta{color:var(--acento)}

/* Fuentes */
ol.fuentes{list-style:none;padding:0;margin:0}
ol.fuentes li{display:flex;gap:12pt;padding:7pt 0;border-bottom:1px dotted var(--linea);font-size:9.5pt;break-inside:avoid}
.fuente-num{flex:none;width:20pt;text-align:right;font-family:"Cormorant Garamond",Georgia,serif;font-size:14pt;color:var(--acento);line-height:1.1}
.fuente-tipo{font-size:7.5pt;color:var(--acento);text-transform:uppercase;letter-spacing:.1em}
.url{font-size:8pt;color:var(--suave);word-break:break-all}
ul.limites{font-size:9.5pt;color:var(--suave);padding-left:16pt}

/* Lugares */
.paises{display:grid;gap:10pt}
.pais-cab{display:flex;justify-content:space-between;align-items:baseline}
.pais-nombre{font-family:"Cormorant Garamond",Georgia,serif;font-size:17pt}
.pais-num{font-family:"Cormorant Garamond",Georgia,serif;font-size:15pt;color:var(--acento)}
.pais-barra{height:5pt;background:var(--linea);border-radius:3pt;overflow:hidden;margin:2pt 0 4pt}
.pais-barra span{display:block;height:100%;background:var(--oro)}
.pais-personas{font-size:9.5pt;margin:0}
ul.movimientos{list-style:none;padding:0;margin:0}
.mov{display:grid;grid-template-columns:86pt 1fr;gap:2pt 14pt;padding:8pt 0;border-bottom:1px dotted var(--linea);break-inside:avoid}
.mov-tipo{grid-row:span 2;font-size:7.5pt;letter-spacing:.14em;text-transform:uppercase;color:var(--suave);padding-top:3pt}
.mov-entre_paises .mov-tipo{color:var(--acento);font-weight:600}
.mov-ruta{font-family:"Cormorant Garamond",Georgia,serif;font-size:15pt}
.flecha{color:var(--oro);margin:0 4pt}
.mov-texto{font-size:9.5pt;color:#463d35}
.nota-nacionalidad{break-inside:avoid;break-after:avoid;font-size:9.5pt;color:#463d35;background:#efe6d6;padding:9pt 12pt;border-left:3px solid var(--oro)}
.tarjeta-titulo{font-family:"Cormorant Garamond",Georgia,serif;font-size:17pt;margin:0 0 4pt !important}
table.lugares{width:100%;border-collapse:collapse;font-size:9.5pt}
table.lugares td{padding:5pt 8pt 5pt 0;border-bottom:1px dotted var(--linea);vertical-align:top}
table.lugares td:last-child{text-align:right;width:1%;white-space:nowrap}
table.lugares tr{break-inside:avoid}

@media print{html{background:none}section{box-shadow:none;margin:0}.pagina{padding:0;background:none}}
`;
