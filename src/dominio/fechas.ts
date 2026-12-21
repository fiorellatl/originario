/**
 * Fechas en formato GEDCOM: "25 JAN 1928", "JAN 1928", "1928", "ABT 1928",
 * "BEF 1930", "AFT 1925", "BET 1927 AND 1928".
 */

export interface RangoAnios {
  desde: number;
  hasta: number;
}

/** Devuelve el rango de años que cubre una fecha GEDCOM, o undefined si no tiene año. */
export function rangoDeAnios(fecha?: string): RangoAnios | undefined {
  if (!fecha) return undefined;
  const anios = [...fecha.matchAll(/\b(\d{3,4})\b/g)].map((m) => Number(m[1]));
  if (anios.length === 0) return undefined;
  const f = fecha.toUpperCase();
  const a = anios[0]!;
  if (f.startsWith("BET") && anios.length >= 2) return { desde: a, hasta: anios[1]! };
  if (f.startsWith("ABT") || f.startsWith("EST") || f.startsWith("CAL")) return { desde: a - 2, hasta: a + 2 };
  if (f.startsWith("BEF")) return { desde: a - 100, hasta: a };
  if (f.startsWith("AFT")) return { desde: a, hasta: a + 100 };
  return { desde: a, hasta: a };
}

/** Año central de una fecha, para ordenar y comparar. */
export function anioAproximado(fecha?: string): number | undefined {
  const r = rangoDeAnios(fecha);
  return r ? Math.round((r.desde + r.hasta) / 2) : undefined;
}

/** true si los dos rangos no pueden referirse al mismo año. */
export function rangosIncompatibles(a?: string, b?: string): boolean {
  const ra = rangoDeAnios(a);
  const rb = rangoDeAnios(b);
  if (!ra || !rb) return false;
  return ra.hasta < rb.desde || rb.hasta < ra.desde;
}
