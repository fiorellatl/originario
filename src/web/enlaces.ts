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
