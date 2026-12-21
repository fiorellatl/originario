import { construirArbol } from "../dominio/arbol.js";
import { nombreCompleto } from "../dominio/expediente.js";
import { seTrataComoViva } from "../dominio/privacidad.js";
import type { Afirmacion, DatosExpediente, Fuente, NivelEvidencia } from "../dominio/tipos.js";
import { anioCorto, fechaLegible } from "../dossier/fechas-es.js";
import { sigueActiva, type Registro } from "./almacen.js";
import { busquedasSugeridas, enlacesParaPaso, type BusquedaSugerida, type EnlacePaso } from "./enlaces.js";

/** Un dato sobre una persona, en una frase para la familia. */
export interface FuenteHallazgo {
  titulo: string;
  tipo: string;
  detalle?: string;
  url?: string;
  /** Lo que dice la fuente, copiado tal cual. */
  cita?: string;
  ubicacion?: string;
}

export interface Hallazgo {
  texto: string;
  nivel: NivelEvidencia;
  /** Por qué le damos ese nivel. */
  porque?: string;
  fuentes: FuenteHallazgo[];
}

export interface PersonaVista {
  id: string;
  nombre: string;
  iniciales: string;
  generacion: number;
  /** Número de Ahnentafel: 1 tú, 2 papá, 3 mamá, 4 abuelo paterno… */
  sosa?: number;
  rama: "raiz" | "paterna" | "materna";
  viva: boolean;
  sexo?: "M" | "F";
  anios?: string;
  lugar?: string;
  /** Qué tan probado está el vínculo con su hijo o hija en el árbol. */
  nivelVinculo?: NivelEvidencia;
  hallazgos: Hallazgo[];
  /** Lo que dijo la familia sobre esta persona. */
  respuesta?: { valor: "si" | "no"; nota?: string; enviada: boolean };
}

export type TipoPaso = "familysearch" | "archivo" | "familia" | "otro";

/** Lo que la página de seguimiento puede mostrar. Nada de vivos salvo su nombre. */
export interface Vista {
  id: string;
  titulo: string;
  estado: Registro["estado"];
  avances: Registro["avances"];
  resumen?: string;
  error?: string;
  personas: PersonaVista[];
  conteo: Record<NivelEvidencia, number>;
  hipotesis: { descripcion: string; confirmar?: string }[];
  contradicciones: { descripcion: string; explicacion?: string }[];
  pasos: { tipo: TipoPaso; descripcion: string; detalle?: string; prioridad: string; enlaces: EnlacePaso[] }[];
  respuestasNuevas: number;
  fuentes: { titulo: string; detalle?: string; tipo: string; url?: string }[];
  limites: string[];
  busquedas: BusquedaSugerida[];
  documentos: number;
}

const NIVEL_TEXTO: Record<NivelEvidencia, string> = {
  CONFIRMADO: "confirmado",
  MUY_PROBABLE: "muy probable",
  POSIBLE: "posible",
  NO_VERIFICADO: "por verificar",
  CONTRADICHO: "contradicho",
};

/** Quita los identificadores internos y los códigos de nivel de un texto del investigador. */
export function limpiarTexto(t: string): string {
  return t
    .replace(/\s*\((?:[^()]*?\s)?(?:per|fue|afi|hip|con|pen)_[0-9a-f]{6,12}\)/gi, "")
    .replace(/\s*\b(?:per|fue|afi|hip|con|pen)_[0-9a-f]{6,12}\b/gi, "")
    .replace(/\b(CONFIRMADO|MUY_PROBABLE|POSIBLE|NO_VERIFICADO|CONTRADICHO)\b/g, (m) => NIVEL_TEXTO[m as NivelEvidencia])
    .replace(/[ \t]+([,.;:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

const VERBO: Partial<Record<Afirmacion["tipo"], string>> = {
  nacimiento: "Nació",
  bautismo: "Fue bautizad/a",
  matrimonio: "Se casó",
  defuncion: "Falleció",
  sepultura: "Fue sepultad/a",
  residencia: "Vivió",
  migracion: "Migró",
};

function frase(a: Afirmacion, datos: DatosExpediente, nombreDe: (id?: string) => string | undefined): string | undefined {
  const sexo = datos.personas.find((p) => p.id === a.sujetoId)?.sexo;
  if (a.tipo === "padre_de" || a.tipo === "madre_de") {
    const hijo = nombreDe(a.objetoId);
    return hijo ? `${a.tipo === "padre_de" ? "Padre" : "Madre"} de ${hijo}` : undefined;
  }
  if (a.tipo === "conyuge_de") {
    const otro = nombreDe(a.objetoId);
    return otro ? `Casad${sexo === "F" ? "a" : "o"} con ${otro}` : undefined;
  }
  if (a.tipo === "ocupacion") return a.valor ? `Trabajó como ${a.valor.charAt(0).toLowerCase()}${a.valor.slice(1)}` : undefined;
  if (a.tipo === "otro") return a.valor ? limpiarTexto(a.valor) : undefined;
  const verbo = (VERBO[a.tipo] ?? a.tipo).replace("/a", sexo === "F" ? "a" : sexo === "M" ? "o" : "o(a)");
  const partes = [verbo];
  const f = fechaLegible(a.fecha);
  if (f) partes.push(/^\d{3,4}$/.test(f) ? `en ${f}` : /^\d/.test(f) ? `el ${f}` : f);
  if (a.lugar) partes.push(a.tipo === "migracion" ? `a ${a.lugar}` : `en ${a.lugar}`);
  return partes.join(" ");
}

function tipoFuente(f: Fuente): string {
  if (f.categoria === "arbol_publico") return "Árbol de otra persona (pista)";
  if (f.categoria === "testimonio") return "Recuerdo familiar (pista)";
  return {
    original: "Documento original",
    imagen_de_original: "Imagen del documento",
    copia_certificada: "Copia certificada",
    transcripcion: "Transcripción",
    indice: "Índice",
    resumen: "Resumen",
    ficha_catalogo: "Ficha de catálogo",
  }[f.formato];
}

function detalleFuente(f: Fuente): string | undefined {
  return [f.institucion, f.localidad, f.fechaDocumento ? fechaLegible(f.fechaDocumento) : undefined].filter(Boolean).join(" · ") || undefined;
}

function urlSegura(u?: string): string | undefined {
  return u && /^https?:\/\//.test(u) ? u.replace(/^http:/, "https:") : undefined;
}

function tipoPaso(tipo: string, texto: string): TipoPaso {
  if (tipo === "entrevista") return "familia";
  if (tipo === "busqueda_manual" || /familysearch/i.test(texto)) return "familysearch";
  if (tipo === "consulta_archivo") return "archivo";
  return "otro";
}

export function armarVista(r: Registro, datos: DatosExpediente): Vista {
  const arbol = construirArbol(datos, datos.raizId, 4, { incluirNoRespaldadas: true });
  const vivos = new Set(datos.personas.filter((p) => seTrataComoViva(p, datos)).map((p) => p.id));
  const reservadas = new Set(datos.fuentes.filter((f) => f.reservada).map((f) => f.id));
  const fuentePorId = new Map(datos.fuentes.map((f) => [f.id, f]));
  const persona = (id?: string) => (id ? datos.personas.find((p) => p.id === id) : undefined);
  const nombre = (id?: string) => {
    const p = persona(id);
    return p ? nombreCompleto(p).replace(/\(nombre desconocido\)\s*/, "").replace(/\(apellido desconocido\)/, "").trim() : undefined;
  };

  // Número de Sosa y rama de cada persona del árbol.
  const sosa = new Map<string, number>();
  const vinculo = new Map<string, NivelEvidencia>();
  if (arbol.raizId) sosa.set(arbol.raizId, 1);
  for (const n of arbol.nodos) {
    const s = sosa.get(n.personaId);
    if (n.padre) {
      vinculo.set(n.padre.personaId, n.padre.nivel);
      if (s && !sosa.has(n.padre.personaId)) sosa.set(n.padre.personaId, s * 2);
    }
    if (n.madre) {
      vinculo.set(n.madre.personaId, n.madre.nivel);
      if (s && !sosa.has(n.madre.personaId)) sosa.set(n.madre.personaId, s * 2 + 1);
    }
  }
  const rama = (s?: number): PersonaVista["rama"] => {
    if (!s || s === 1) return "raiz";
    let x = s;
    while (x > 3) x = Math.floor(x / 2);
    return x === 2 ? "paterna" : "materna";
  };

  const hallazgosDe = (id: string): Hallazgo[] =>
    datos.afirmaciones
      .filter((a) => (a.sujetoId === id || (a.tipo === "conyuge_de" && a.objetoId === id)) && a.nivel !== "CONTRADICHO")
      .filter((a) => !a.citas.length || a.citas.some((c) => !reservadas.has(c.fuenteId)))
      .filter((a) => !(a.tipo === "conyuge_de" && vivos.has(a.sujetoId === id ? a.objetoId! : a.sujetoId)))
      .map((a): Hallazgo | undefined => {
        const texto = a.tipo === "conyuge_de" && a.objetoId === id
          ? (nombre(a.sujetoId) ? `Casad${persona(id)?.sexo === "F" ? "a" : "o"} con ${nombre(a.sujetoId)}` : undefined)
          : frase(a, datos, nombre);
        const fuentes = a.citas
          .filter((c) => !reservadas.has(c.fuenteId) && fuentePorId.has(c.fuenteId))
          .map((c): FuenteHallazgo => {
            const f = fuentePorId.get(c.fuenteId)!;
            return {
              titulo: f.titulo,
              tipo: tipoFuente(f),
              detalle: detalleFuente(f),
              url: urlSegura(f.url),
              cita: c.transcripcion?.trim() ? c.transcripcion.trim().slice(0, 600) : undefined,
              ubicacion: c.ubicacion,
            };
          });
        return texto ? { texto, nivel: a.nivel, porque: a.razonamiento ? limpiarTexto(a.razonamiento) : undefined, fuentes } : undefined;
      })
      .filter((x): x is Hallazgo => !!x);

  const conteo = { CONFIRMADO: 0, MUY_PROBABLE: 0, POSIBLE: 0, NO_VERIFICADO: 0, CONTRADICHO: 0 } as Record<NivelEvidencia, number>;
  for (const a of datos.afirmaciones) if (!vivos.has(a.sujetoId)) conteo[a.nivel]++;

  const caida = r.estado === "investigando" && !sigueActiva(r);
  return {
    id: r.id,
    titulo: datos.titulo,
    // Si una investigación lleva 20 minutos sin novedades, se cayó.
    estado: caida ? "error" : r.estado,
    avances: r.avances.slice(-40),
    resumen: r.estado === "listo" && r.resumen ? limpiarTexto(r.resumen) : undefined,
    error: r.estado === "error" || caida ? "La búsqueda se detuvo antes de terminar. Lo encontrado está guardado; puedes seguir subiendo un documento." : undefined,
    personas: arbol.nodos.map((n): PersonaVista => {
      const p = persona(n.personaId)!;
      const viva = vivos.has(p.id);
      const nac = anioCorto(n.nacimiento?.fecha);
      const def = anioCorto(n.defuncion?.fecha);
      const s = sosa.get(p.id);
      const nom = nombre(p.id) ?? "";
      return {
        id: p.id,
        nombre: nom,
        iniciales: nom.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join(""),
        generacion: n.generacion,
        sosa: s,
        rama: rama(s),
        viva,
        sexo: p.sexo,
        anios: viva ? undefined : nac && def ? `${nac} – ${def}` : nac ? `n. ${nac}` : def ? `† ${def}` : undefined,
        lugar: viva ? undefined : n.nacimiento?.lugar?.split(",")[0],
        nivelVinculo: vinculo.get(p.id),
        hallazgos: viva ? [] : hallazgosDe(p.id),
        respuesta: (() => {
          const x = r.respuestas?.find((y) => y.personaId === p.id);
          return x ? { valor: x.valor, nota: x.nota, enviada: !!x.enviada } : undefined;
        })(),
      };
    }),
    conteo,
    hipotesis: datos.hipotesis
      .filter((h) => h.estado === "abierta" && !h.personasIds.every((id) => vivos.has(id)))
      .map((h) => ({ descripcion: limpiarTexto(h.descripcion), confirmar: h.evidenciaParaConfirmar ? limpiarTexto(h.evidenciaParaConfirmar) : undefined })),
    contradicciones: datos.contradicciones.map((c) => ({
      descripcion: limpiarTexto(c.descripcion),
      explicacion: c.explicacionPosible ? limpiarTexto(c.explicacionPosible) : undefined,
    })),
    pasos: datos.pendientes
      .filter((p) => p.tipo !== "busqueda_agente")
      .sort((a, b) => ["alta", "media", "baja"].indexOf(a.prioridad) - ["alta", "media", "baja"].indexOf(b.prioridad))
      .slice(0, 12)
      .map((p) => ({
        tipo: tipoPaso(p.tipo, `${p.descripcion} ${p.detalle ?? ""}`),
        descripcion: limpiarTexto(p.descripcion),
        detalle: p.detalle ? limpiarTexto(p.detalle) : undefined,
        prioridad: p.prioridad,
        enlaces: enlacesParaPaso(`${p.descripcion} ${p.detalle ?? ""}`, datos),
      })),
    respuestasNuevas: (r.respuestas ?? []).filter((x) => !x.enviada).length,
    fuentes: datos.fuentes
      .filter((f) => !f.reservada && f.categoria !== "testimonio")
      .slice(0, 40)
      .map((f) => ({
        titulo: f.titulo,
        detalle: detalleFuente(f),
        tipo: tipoFuente(f),
        url: urlSegura(f.url),
      })),
    limites: datos.limites.map(limpiarTexto),
    busquedas: busquedasSugeridas(datos),
    documentos: r.documentos.length,
  };
}

