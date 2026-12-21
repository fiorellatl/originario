/** Convierte fechas GEDCOM a español legible: "25 JAN 1928" → "25 de enero de 1928". */

const MESES: Record<string, string> = {
  JAN: "enero", FEB: "febrero", MAR: "marzo", APR: "abril", MAY: "mayo", JUN: "junio",
  JUL: "julio", AUG: "agosto", SEP: "septiembre", OCT: "octubre", NOV: "noviembre", DEC: "diciembre",
};

function simple(f: string): string {
  const partes = f.trim().split(/\s+/);
  if (partes.length === 3) {
    const [d, m, a] = partes;
    return `${Number(d)} de ${MESES[m!.toUpperCase()] ?? m} de ${a}`;
  }
  if (partes.length === 2) {
    const [m, a] = partes;
    return `${MESES[m!.toUpperCase()] ?? m} de ${a}`;
  }
  return f.trim();
}

export function fechaLegible(fecha?: string): string | undefined {
  if (!fecha) return undefined;
  const f = fecha.trim();
  const bet = f.match(/^BET\s+(.+?)\s+AND\s+(.+)$/i);
  if (bet) return `entre ${simple(bet[1]!)} y ${simple(bet[2]!)}`;
  const pre = f.match(/^(ABT|EST|CAL|BEF|AFT)\s+(.+)$/i);
  if (pre) {
    const prefijo = { ABT: "hacia", EST: "hacia", CAL: "hacia", BEF: "antes de", AFT: "después de" }[pre[1]!.toUpperCase()];
    return `${prefijo} ${simple(pre[2]!)}`;
  }
  return simple(f);
}

/** Solo el año, para el árbol y la línea de tiempo ("c. 1920", "1927–1928"). */
export function anioCorto(fecha?: string): string | undefined {
  if (!fecha) return undefined;
  const anios = [...fecha.matchAll(/\b(\d{4})\b/g)].map((m) => m[1]!);
  if (anios.length === 0) return undefined;
  const f = fecha.toUpperCase();
  if (f.startsWith("BET") && anios.length >= 2) return `${anios[0]}–${anios[1]}`;
  if (/^(ABT|EST|CAL)/.test(f)) return `c. ${anios[0]}`;
  if (f.startsWith("BEF")) return `ant. ${anios[0]}`;
  if (f.startsWith("AFT")) return `post. ${anios[0]}`;
  return anios[0];
}
