import { construirArbol } from "../dominio/arbol.js";
import { nombreCompleto } from "../dominio/expediente.js";
import { rangoDeAnios } from "../dominio/fechas.js";
import type { DatosExpediente, Persona } from "../dominio/tipos.js";

/**
 * Búsquedas de FamilySearch listas para abrir con la cuenta de cada persona.
 * Solo armamos el enlace: la búsqueda la hace la persona en FamilySearch.
 */

export interface BusquedaSugerida {
  personaId: string;
  persona: string;
  descripcion: string;
  url: string;
}

const BASE = "https://www.familysearch.org/search/record/results";

function limpio(x?: string) {
  return x && !x.startsWith("(") ? x : undefined;
}

export function urlBusquedaFamilySearch(p: {
  nombres?: string;
  apellido?: string;
  lugar?: string;
  desde?: number;
  hasta?: number;
  nombrePadre?: string;
  apellidoPadre?: string;
  nombreMadre?: string;
  apellidoMadre?: string;
}): string {
  const q = new URLSearchParams();
  if (p.nombres) q.set("q.givenName", p.nombres);
  if (p.apellido) q.set("q.surname", p.apellido);
  if (p.lugar) q.set("q.anyPlace", p.lugar);
  if (p.desde) q.set("q.birthLikeDate.from", String(p.desde));
  if (p.hasta) q.set("q.birthLikeDate.to", String(p.hasta));
  if (p.nombrePadre) q.set("q.fatherGivenName", p.nombrePadre);
  if (p.apellidoPadre) q.set("q.fatherSurname", p.apellidoPadre);
  if (p.nombreMadre) q.set("q.motherGivenName", p.nombreMadre);
  if (p.apellidoMadre) q.set("q.motherSurname", p.apellidoMadre);
  return `${BASE}?${q}`;
}

/** Una búsqueda por antepasado fallecido (los vivos no se buscan). */
export function busquedasSugeridas(datos: DatosExpediente, maximo = 8): BusquedaSugerida[] {
  const arbol = construirArbol(datos, datos.raizId, 4, { incluirNoRespaldadas: true });
  const persona = (id?: string): Persona | undefined => datos.personas.find((p) => p.id === id);
  const salida: BusquedaSugerida[] = [];
  for (const n of arbol.nodos) {
    if (n.privada || n.generacion === 0) continue;
    const p = persona(n.personaId);
    if (!p) continue;
    const padre = persona(n.padre?.personaId);
    const madre = persona(n.madre?.personaId);
    const rango = rangoDeAnios(n.nacimiento?.fecha);
    const lugar = n.nacimiento?.lugar?.split(",")[0]?.trim();
    const apellido = [limpio(p.apellidoPaterno), limpio(p.apellidoMaterno)].filter(Boolean).join(" ");
    salida.push({
      personaId: p.id,
      persona: nombreCompleto(p).replace(/\(nombre desconocido\)\s*/, ""),
      descripcion: [
        rango ? `nacimiento entre ${rango.desde - 2} y ${rango.hasta + 2}` : undefined,
        lugar ? `en ${lugar}` : undefined,
        padre || madre ? "con nombres de los padres" : undefined,
      ]
        .filter(Boolean)
        .join(", "),
      url: urlBusquedaFamilySearch({
        nombres: limpio(p.nombres),
        apellido: apellido || undefined,
        lugar,
        desde: rango ? rango.desde - 2 : undefined,
        hasta: rango ? rango.hasta + 2 : undefined,
        nombrePadre: limpio(padre?.nombres),
        apellidoPadre: limpio(padre?.apellidoPaterno),
        nombreMadre: limpio(madre?.nombres),
        apellidoMadre: limpio(madre?.apellidoPaterno),
      }),
    });
    if (salida.length >= maximo) break;
  }
  return salida;
}

export interface EnlacePaso {
  texto: string;
  url: string;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Lugares que reconocemos en un pendiente, con dónde conviene buscar. */
const LUGARES: { claves: RegExp; lugar: string; extra?: EnlacePaso }[] = [
  {
    claves: /\b(italia|italy|genova|genoa|liguria|chiavari|rapallo|savona|piamonte|piemonte|lombardia|napoles|napoli|sicilia|calabria|toscana)\b/,
    lugar: "Italia",
    extra: { texto: "Buscar en Antenati (archivos del Estado italiano)", url: "https://antenati.cultura.gov.it/search-nominative/" },
  },
  { claves: /\b(espana|spain)\b/, lugar: "España", extra: { texto: "Buscar en PARES (archivos de España)", url: "https://pares.mcu.es/" } },
  { claves: /\b(chiclayo|lambayeque)\b/, lugar: "Lambayeque, Perú" },
  { claves: /\b(huancayo|junin)\b/, lugar: "Junín, Perú" },
  { claves: /\b(lima|callao)\b/, lugar: "Lima, Perú" },
  { claves: /\b(peru)\b/, lugar: "Perú" },
];

/**
 * Enlaces listos para abrir a partir de un pendiente: reconoce a quién y dónde
 * menciona, y arma la búsqueda. Si no reconoce a nadie, no inventa enlaces.
 */
export function enlacesParaPaso(texto: string, datos: DatosExpediente): EnlacePaso[] {
  const t = sinTildes(texto);
  const lugar = LUGARES.find((l) => l.claves.test(t));
  const personas = datos.personas.filter((p) => {
    const nom = limpio(p.nombres)?.split(/\s+/)[0];
    const ap = limpio(p.apellidoPaterno);
    return nom && ap && t.includes(sinTildes(nom)) && t.includes(sinTildes(ap));
  });
  const salida: EnlacePaso[] = [];
  const quien = personas.find((p) => p.viva !== true);
  if (quien) {
    const anio = t.match(/\b(1[5-9]\d\d)\b/)?.[1];
    salida.push({
      texto: `Buscar a ${[limpio(quien.nombres)?.split(/\s+/)[0], limpio(quien.apellidoPaterno)].join(" ")} en FamilySearch${lugar ? ` (${lugar.lugar})` : ""}`,
      url: urlBusquedaFamilySearch({
        nombres: limpio(quien.nombres),
        apellido: [limpio(quien.apellidoPaterno), limpio(quien.apellidoMaterno)].filter(Boolean).join(" ") || undefined,
        lugar: lugar?.lugar,
        desde: anio ? Number(anio) - 5 : undefined,
        hasta: anio ? Number(anio) + 5 : undefined,
      }),
    });
  }
  if (lugar?.extra) salida.push(lugar.extra);
  return salida;
}
