/**
 * Lectura sencilla de lugares escritos como "Ciudad, Región, País".
 * Si no se escribe el país pero la región es un departamento del Perú,
 * se entiende Perú (es el caso más común en los datos de la familia).
 */

const DEPARTAMENTOS_PERU = [
  "amazonas", "ancash", "áncash", "apurimac", "apurímac", "arequipa", "ayacucho", "cajamarca", "callao", "cusco", "cuzco",
  "huancavelica", "huanuco", "huánuco", "ica", "junin", "junín", "la libertad", "lambayeque", "lima", "loreto",
  "madre de dios", "moquegua", "pasco", "piura", "puno", "san martin", "san martín", "tacna", "tumbes", "ucayali",
  // Ciudades frecuentes que a veces se escriben solas.
  "huancayo", "trujillo", "chiclayo", "huamachuco", "chimbote", "huaraz", "iquitos", "pucallpa", "jauja", "tarma",
];

const ALIAS_PAIS: Record<string, string> = {
  peru: "Perú", perú: "Perú", italia: "Italia", italy: "Italia", espana: "España", españa: "España", spain: "España",
  china: "China", japon: "Japón", japón: "Japón", alemania: "Alemania", francia: "Francia", "reino unido": "Reino Unido",
  inglaterra: "Reino Unido", chile: "Chile", bolivia: "Bolivia", ecuador: "Ecuador", colombia: "Colombia", argentina: "Argentina",
  "estados unidos": "Estados Unidos", eeuu: "Estados Unidos", "ee. uu.": "Estados Unidos", usa: "Estados Unidos",
  libano: "Líbano", líbano: "Líbano", siria: "Siria", palestina: "Palestina", croacia: "Croacia", austria: "Austria",
  portugal: "Portugal", suiza: "Suiza", polonia: "Polonia", venezuela: "Venezuela", brasil: "Brasil", mexico: "México", méxico: "México",
};

function limpiar(x: string): string {
  return x.trim().toLowerCase().replace(/\s+/g, " ");
}

function partes(lugar: string): string[] {
  return lugar.split(",").map((x) => x.trim()).filter(Boolean);
}

/** País del lugar, o undefined si no se puede saber. */
export function paisDe(lugar?: string): string | undefined {
  if (!lugar) return undefined;
  const ps = partes(lugar);
  const ultimo = ps.at(-1);
  if (!ultimo) return undefined;
  const alias = ALIAS_PAIS[limpiar(ultimo)];
  if (alias) return alias;
  if (ps.some((p) => DEPARTAMENTOS_PERU.includes(limpiar(p)))) return "Perú";
  // Con tres o más partes, la última suele ser el país aunque no lo conozcamos.
  return ps.length >= 3 ? ultimo : undefined;
}

/** Ciudad o localidad: la primera parte que no sea una dirección. */
export function ciudadDe(lugar?: string): string | undefined {
  if (!lugar) return undefined;
  const ps = partes(lugar).filter((p) => !/^(jr|jir[oó]n|av|avenida|calle|ca\.|psje|pasaje)\b/i.test(p) && !/\d/.test(p));
  return ps[0];
}

/** "Ciudad, País" sin regiones intermedias, para espacios pequeños. */
export function lugarBreve(lugar?: string): string | undefined {
  const ciudad = ciudadDe(lugar);
  const pais = paisDe(lugar);
  if (!ciudad) return pais;
  return pais && limpiar(pais) !== limpiar(ciudad) ? `${ciudad}, ${pais}` : ciudad;
}

export type TipoMovimiento = "entre_paises" | "interno";

/** Compara dónde nació alguien con dónde nació su hijo o hija. */
export function compararLugares(lugarPadre?: string, lugarHijo?: string): TipoMovimiento | undefined {
  const pa = paisDe(lugarPadre);
  const ph = paisDe(lugarHijo);
  if (pa && ph && pa !== ph) return "entre_paises";
  const ca = ciudadDe(lugarPadre);
  const ch = ciudadDe(lugarHijo);
  if (ca && ch && limpiar(ca) !== limpiar(ch) && (!pa || !ph || pa === ph)) return "interno";
  return undefined;
}
