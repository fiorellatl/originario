import { construirArbol, type NodoArbol } from "../dominio/arbol.js";
import { compararNivel } from "../dominio/evidencia.js";
import { nombreCompleto } from "../dominio/expediente.js";
import { anioAproximado } from "../dominio/fechas.js";
import { seTrataComoViva } from "../dominio/privacidad.js";
import type { Afirmacion, DatosExpediente, Fuente, NivelEvidencia, Persona } from "../dominio/tipos.js";
import { anioCorto, fechaLegible } from "./fechas-es.js";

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

function arbolSVG(c: Contexto, nodos: NodoArbol[], maxGen: number): string {
  const porId = new Map(nodos.map((n) => [n.personaId, n]));
  const raiz = nodos.find((n) => n.generacion === 0);
  if (!raiz) return "";

  // Posición de pedigrí: generación g, índice i (padre 2i, madre 2i+1).
  const pos = new Map<string, { g: number; i: number }>();
  const recorrer = (id: string, g: number, i: number) => {
    if (pos.has(id) || g > maxGen) return;
    pos.set(id, { g, i });
    const n = porId.get(id);
    if (n?.padre && porId.has(n.padre.personaId)) recorrer(n.padre.personaId, g + 1, 2 * i);
    if (n?.madre && porId.has(n.madre.personaId)) recorrer(n.madre.personaId, g + 1, 2 * i + 1);
  };
  recorrer(raiz.personaId, 0, 0);

  const generaciones = Math.max(...[...pos.values()].map((p) => p.g)) + 1;
  const ANCHO = 1000;
  const ALTO = 620;
  const MARGEN = 10;
  const anchoCol = (ANCHO - MARGEN * 2) / generaciones;
  const caja = { w: Math.min(190, anchoCol - 26), h: 46 };
  const x = (g: number) => MARGEN + g * anchoCol;
  const y = (g: number, i: number) => {
    const slots = 2 ** g;
    return MARGEN + ((i + 0.5) * (ALTO - MARGEN * 2)) / slots;
  };

  const lineas: string[] = [];
  const cajas: string[] = [];
  for (const [id, { g, i }] of pos) {
    const n = porId.get(id)!;
    const cx = x(g);
    const cy = y(g, i);
    for (const [rel, j] of [[n.padre, 2 * i], [n.madre, 2 * i + 1]] as const) {
      if (!rel || !pos.has(rel.personaId)) continue;
      const px = x(g + 1);
      const py = y(g + 1, j);
      const medio = cx + caja.w + (px - cx - caja.w) / 2;
      lineas.push(
        `<path d="M${cx + caja.w} ${cy} H${medio} V${py} H${px}" fill="none" ${estiloLinea(rel.nivel)}/>`,
      );
    }
    const persona = c.datos.personas.find((p) => p.id === id)!;
    const privada = c.privadas.has(id);
    const nombre = nombreVisible(c, persona);
    const nac = privada ? undefined : anioCorto(n.nacimiento?.fecha);
    const def = privada ? undefined : anioCorto(n.defuncion?.fecha);
    const vida = nac && def ? `${nac} – ${def}` : nac ? `n. ${nac}` : def ? `† ${def}` : "";
    const tamano = g >= 4 ? 10.5 : g >= 3 ? 11.5 : 13;
    const [l1, l2] = partirNombre(nombre, Math.floor(caja.w / (tamano * 0.52)));
    const raizClase = g === 0 ? " caja-raiz" : "";
    cajas.push(`<g class="caja${raizClase}">
  <rect x="${cx}" y="${cy - caja.h / 2}" width="${caja.w}" height="${caja.h}" rx="3"/>
  <text x="${cx + 10}" y="${cy - (l2 ? 7 : vida ? 2 : -4)}" font-size="${tamano}" class="caja-nombre">${esc(l1)}</text>
  ${l2 ? `<text x="${cx + 10}" y="${cy + 6}" font-size="${tamano}" class="caja-nombre">${esc(l2)}</text>` : ""}
  ${vida ? `<text x="${cx + 10}" y="${cy + (l2 ? 18 : 14)}" font-size="${tamano - 2}" class="caja-fechas">${esc(vida)}</text>` : ""}
</g>`);
  }
  return `<svg class="arbol" viewBox="0 0 ${ANCHO} ${ALTO}" role="img" aria-label="Árbol genealógico">
${lineas.join("\n")}
${cajas.join("\n")}
</svg>`;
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
  if (a.lugar) partes.push(`en ${a.lugar}`);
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

function ficha(c: Contexto, p: Persona, generacion: number): string {
  const privada = c.privadas.has(p.id);
  const nombre = esc(nombreVisible(c, p));
  const parentesco = generacion <= 0 ? "" : `<p class="ficha-gen">${esc(nombreGeneracion(generacion))}</p>`;
  if (privada) {
    return `<article class="ficha ficha-viva">${parentesco}<h3>${nombre}</h3>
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
    ...eventos.map((a) => `<li><span class="dato">${fraseEvento(c, a)}${referencias(c, a)}</span>${insignia(a.nivel)}</li>`),
    ...relaciones.map(({ a, frase }) => `<li><span class="dato">${frase}${referencias(c, a)}</span>${insignia(a.nivel)}</li>`),
  ];
  const variantes = p.variantes.filter((v) => !v.startsWith("("));
  return `<article class="ficha">${parentesco}<h3>${nombre}</h3>
${variantes.length ? `<p class="variantes">También escrito: ${variantes.map(esc).join(" · ")}</p>` : ""}
<ul class="datos">${filas.join("\n") || '<li class="vacio">Aún no hay datos documentados.</li>'}</ul>
${p.notas ? `<p class="notas">${esc(p.notas).replace(/\n/g, "<br>")}</p>` : ""}
</article>`;
}

function nombreGeneracion(g: number): string {
  if (g <= 0) return "";
  return ["", "Padres", "Abuelos", "Bisabuelos", "Tatarabuelos", "Trastatarabuelos"][g] ?? `Generación ${g}`;
}

/* ---------- Línea de tiempo ---------- */

function lineaDeTiempo(c: Contexto): string {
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
  const items = eventos.map((a) => {
    const p = c.datos.personas.find((x) => x.id === a.sujetoId)!;
    return `<li><span class="tl-anio">${esc(anioCorto(a.fecha))}</span><span class="tl-texto"><strong>${esc(nombreVisible(c, p))}</strong> · ${fraseEvento(c, a).replace(/^./, (m) => m.toLowerCase())}${referencias(c, a)} ${insignia(a.nivel)}</span></li>`;
  });
  return `<section class="pagina"><h2>Línea de tiempo</h2><ol class="tl">${items.join("\n")}</ol></section>`;
}

/* ---------- Documento ---------- */

export function generarDossier(datos: DatosExpediente, opciones: OpcionesDossier = {}): string {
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

  // Numerar fuentes en orden de aparición en las fichas.
  const ordenPersonas = arbol.nodos.map((n) => n.personaId);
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
  const personasFallecidas = arbol.nodos.filter((n) => !n.privada).length;
  const apellidos = [...new Set(arbol.nodos.map((n) => datos.personas.find((p) => p.id === n.personaId)!.apellidoPaterno))];

  const fichas = arbol.nodos.map((n) => ficha(c, datos.personas.find((p) => p.id === n.personaId)!, n.generacion));
  const fuera = datos.personas.filter((p) => !ordenPersonas.includes(p.id) && !privadas.has(p.id));

  const fuentesHTML = [...c.numeroFuente.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([id, n]) => {
      const f = fuentesVisibles.get(id)!;
      const detalle = [f.institucion, f.archivo, f.localidad, f.pais, fechaLegible(f.fechaDocumento), f.signatura].filter(Boolean).map((x) => esc(x));
      return `<li value="${n}"><strong>${esc(f.titulo)}</strong>${detalle.length ? `. ${detalle.join(", ")}` : ""}. <span class="fuente-tipo">${esc(etiquetaFormato(f))}</span>${f.url ? ` <span class="url">${esc(f.url)}</span>` : ""}</li>`;
    });

  const hipotesis = datos.hipotesis.filter((h) => h.estado === "abierta" && !h.personasIds.every((id) => privadas.has(id)));
  const pendientes = datos.pendientes.filter((p) => p.tipo !== "busqueda_agente").sort((a, b) => ["alta", "media", "baja"].indexOf(a.prioridad) - ["alta", "media", "baja"].indexOf(b.prioridad));

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${esc(titulo)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400&family=Source+Sans+3:wght@400;600&display=swap" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>

<section class="portada">
  <div class="portada-marco">
    <p class="portada-sup">Historia familiar</p>
    <h1>${esc(titulo)}</h1>
    ${opciones.subtitulo ? `<p class="portada-sub">${esc(opciones.subtitulo)}</p>` : ""}
    <div class="portada-apellidos">${apellidos.map((a) => `<span>${esc(a)}</span>`).join('<span class="punto">·</span>')}</div>
    ${opciones.dedicatoria ? `<p class="dedicatoria">${esc(opciones.dedicatoria)}</p>` : ""}
    <p class="portada-pie">${raiz ? `Investigación preparada para ${esc(nombreVisible(c, raiz))}<br>` : ""}${esc(fechaHoy)}</p>
  </div>
</section>

<section class="pagina">
  <h2>Sobre esta investigación</h2>
  <p class="entrada">Este dossier reúne lo que se sabe hoy de ${personasFallecidas === 1 ? "un antepasado" : `${personasFallecidas} antepasados`} y cómo se sabe. Cada dato lleva su fuente y un nivel de confianza: lo que está probado por documentos se distingue de lo que todavía es una pista.</p>
  <div class="cifras">
    ${(["CONFIRMADO", "MUY_PROBABLE", "POSIBLE", "NO_VERIFICADO"] as const)
      .map((n) => `<div class="cifra"><span class="cifra-num">${conteo(n)}</span>${insignia(n)}<p>${EXPLICACION_NIVEL[n]}</p></div>`)
      .join("\n    ")}
  </div>
  ${datos.contradicciones.length ? `<p>Hay <strong>${datos.contradicciones.length}</strong> ${datos.contradicciones.length === 1 ? "contradicción registrada" : "contradicciones registradas"} entre fuentes. No se resolvieron en silencio: se explican al final.</p>` : ""}
  <p class="nota-metodo">Las personas vivas aparecen solo con su nombre. Los árboles publicados por terceros y los recuerdos familiares se usan como pistas, nunca como prueba.</p>
</section>

<section class="pagina pagina-horizontal">
  <h2>Árbol familiar</h2>
  ${arbolSVG(c, arbol.nodos, maxGen)}
  <div class="leyenda">
    <span><svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" ${estiloLinea("CONFIRMADO")}/></svg>Confirmado</span>
    <span><svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" ${estiloLinea("MUY_PROBABLE")}/></svg>Muy probable</span>
    <span><svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" ${estiloLinea("POSIBLE")}/></svg>Posible</span>
    <span><svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" ${estiloLinea("NO_VERIFICADO")}/></svg>Por verificar</span>
  </div>
</section>

<section class="pagina">
  <h2>Las personas</h2>
  ${fichas.join("\n")}
  ${fuera.length ? `<h2 class="h2-sec">Otros parientes</h2>${fuera.map((p) => ficha(c, p, -1)).join("\n")}` : ""}
</section>

${lineaDeTiempo(c)}

${hipotesis.length || datos.contradicciones.length || pendientes.length ? `<section class="pagina">
  <h2>Lo que falta descubrir</h2>
  ${datos.contradicciones.length ? `<h3>Contradicciones</h3><ul class="lista">${datos.contradicciones.map((x) => `<li>${esc(x.descripcion)}${x.explicacionPosible ? `<br><em>${esc(x.explicacionPosible)}</em>` : ""}</li>`).join("")}</ul>` : ""}
  ${hipotesis.length ? `<h3>Hipótesis abiertas</h3><ul class="lista">${hipotesis.map((h) => `<li>${esc(h.descripcion)}<br><span class="sub">Se confirmaría con: ${esc(h.evidenciaParaConfirmar)}</span></li>`).join("")}</ul>` : ""}
  ${pendientes.length ? `<h3>Próximos pasos</h3><ol class="lista">${pendientes.map((p) => `<li>${esc(p.descripcion)}${p.detalle ? `<br><span class="sub">${esc(p.detalle)}</span>` : ""}</li>`).join("")}</ol>` : ""}
</section>` : ""}

<section class="pagina">
  <h2>Fuentes</h2>
  <ol class="fuentes">${fuentesHTML.join("\n")}</ol>
  ${datos.limites.length ? `<h3>Límites de la investigación</h3><ul class="lista lista-chica">${datos.limites.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
  <p class="colofon">Preparado con Originario · ${esc(fechaHoy)}</p>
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
:root{--papel:#fbf8f2;--tinta:#2b2621;--suave:#6b6258;--gris:#a39a8f;--linea:#e4dccf;--acento:#9a4a2f;--verde:#3f6b4e;--azul:#3d5a80;--ambar:#a8741a}
@page{size:A4;margin:22mm 20mm 20mm}
@page horizontal{size:A4 landscape;margin:14mm 16mm}
*{box-sizing:border-box}
html{background:#e9e4da}
body{margin:0;font-family:"Source Sans 3","Segoe UI",system-ui,sans-serif;font-size:10.5pt;line-height:1.5;color:var(--tinta)}
h1,h2,h3{font-family:"Cormorant Garamond",Georgia,"Times New Roman",serif;font-weight:500;line-height:1.15;margin:0}
h2{font-size:26pt;margin-bottom:14pt;padding-bottom:8pt;border-bottom:1px solid var(--linea)}
h2.h2-sec{font-size:20pt;margin-top:24pt}
h3{font-size:16pt;margin:16pt 0 6pt}
.pagina,.portada{background:var(--papel);page-break-after:always;break-after:page}
@media screen{.pagina,.portada{max-width:210mm;margin:16px auto;padding:22mm 20mm;box-shadow:0 1px 6px rgba(0,0,0,.12)}.pagina-horizontal{max-width:297mm}}
.pagina-horizontal{page:horizontal}
.portada{display:flex;align-items:stretch;min-height:257mm;padding:0}
@media screen{.portada{min-height:297mm;padding:14mm}}
.portada-marco{flex:1;border:1px solid var(--tinta);outline:1px solid var(--tinta);outline-offset:-7px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:30mm 18mm}
.portada-sup{letter-spacing:.32em;text-transform:uppercase;font-size:9pt;color:var(--suave);margin:0 0 18pt}
.portada h1{font-size:40pt;font-weight:500}
.portada-sub{font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;font-size:16pt;color:var(--suave);margin:10pt 0 0}
.portada-apellidos{margin:34pt 0 0;font-family:"Cormorant Garamond",Georgia,serif;font-size:15pt;letter-spacing:.08em;color:var(--acento)}
.portada-apellidos .punto{margin:0 .6em;color:var(--gris)}
.dedicatoria{font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;font-size:14pt;max-width:110mm;margin:40pt auto 0}
.portada-pie{margin-top:auto;padding-top:40pt;font-size:9.5pt;color:var(--suave);letter-spacing:.04em}
.entrada{font-family:"Cormorant Garamond",Georgia,serif;font-size:15pt;line-height:1.45;margin:0 0 18pt}
.cifras{display:grid;grid-template-columns:repeat(4,1fr);gap:10pt;margin:6pt 0 18pt}
.cifra{border-top:2px solid var(--tinta);padding-top:8pt}
.cifra-num{display:block;font-family:"Cormorant Garamond",Georgia,serif;font-size:30pt;line-height:1}
.cifra p{font-size:8.5pt;color:var(--suave);margin:6pt 0 0}
.nota-metodo{font-size:9pt;color:var(--suave);border-left:2px solid var(--linea);padding-left:10pt}
.nivel{display:inline-block;font-size:7.5pt;font-weight:600;letter-spacing:.06em;text-transform:uppercase;padding:1pt 6pt;border-radius:9pt;white-space:nowrap;vertical-align:1pt}
.nivel-confirmado{background:var(--verde);color:#fff}
.nivel-muy_probable{background:var(--azul);color:#fff}
.nivel-posible{border:1px solid var(--ambar);color:var(--ambar)}
.nivel-no_verificado{border:1px dashed var(--gris);color:var(--suave)}
.nivel-contradicho{background:var(--acento);color:#fff}
svg.arbol{width:100%;height:auto;display:block;margin:4pt 0 8pt}
@media print{svg.arbol{height:148mm}}
.caja rect{fill:#fff;stroke:var(--linea);stroke-width:1}
.caja-raiz rect{stroke:var(--tinta);stroke-width:1.4}
.caja-nombre{font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;fill:var(--tinta)}
.caja-fechas{font-family:"Source Sans 3",system-ui,sans-serif;fill:var(--suave)}
.leyenda{display:flex;gap:18pt;font-size:8.5pt;color:var(--suave)}
.leyenda span{display:inline-flex;align-items:center;gap:6pt}
.ficha{break-inside:avoid;padding:12pt 0 10pt;border-bottom:1px solid var(--linea)}
.ficha h3{margin:0 0 4pt;font-size:18pt}
.ficha-gen{margin:0;font-size:8pt;letter-spacing:.2em;text-transform:uppercase;color:var(--acento)}
.variantes,.notas{font-size:9pt;color:var(--suave);margin:2pt 0 6pt}
.notas{font-style:italic}
.nota-privada{font-size:9.5pt;color:var(--suave);margin:2pt 0}
ul.datos{list-style:none;margin:6pt 0 0;padding:0}
ul.datos li{display:flex;justify-content:space-between;align-items:baseline;gap:12pt;padding:3pt 0;border-top:1px dotted var(--linea)}
ul.datos li:first-child{border-top:0}
ul.datos li.vacio{color:var(--suave);font-style:italic}
sup.ref{font-size:7pt;color:var(--acento);margin-left:2pt}
ol.tl{list-style:none;margin:0;padding:0 0 0 0;border-left:1px solid var(--linea)}
ol.tl li{display:flex;gap:14pt;padding:5pt 0 5pt 14pt;position:relative;break-inside:avoid}
ol.tl li::before{content:"";position:absolute;left:-3.5pt;top:10pt;width:6pt;height:6pt;border-radius:50%;background:var(--acento)}
.tl-anio{font-family:"Cormorant Garamond",Georgia,serif;font-size:14pt;min-width:62pt;line-height:1.1}
.lista{padding-left:16pt}
.lista li{margin:0 0 7pt}
.lista .sub{font-size:9pt;color:var(--suave)}
.lista-chica{font-size:9pt;color:var(--suave)}
ol.fuentes{padding-left:20pt;font-size:9.5pt}
ol.fuentes li{margin:0 0 6pt;break-inside:avoid}
.fuente-tipo{font-size:8.5pt;color:var(--acento);text-transform:uppercase;letter-spacing:.05em}
.url{display:block;font-size:8pt;color:var(--suave);word-break:break-all}
.colofon{margin-top:30pt;font-size:8.5pt;color:var(--gris);text-align:center;letter-spacing:.1em}
@media print{html{background:none}.pagina,.portada{background:none;box-shadow:none;margin:0;padding:0}.portada{min-height:253mm}}
`;
