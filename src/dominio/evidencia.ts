import type { Afirmacion, Fuente, NivelEvidencia } from "./tipos.js";

/**
 * Reglas que deciden el nivel máximo que una afirmación puede tener según sus
 * citas. Están en código, no solo en el prompt: el agente no puede marcar algo
 * como CONFIRMADO si no citó un documento original.
 */

const RANGO: Record<NivelEvidencia, number> = {
  CONTRADICHO: 0,
  NO_VERIFICADO: 1,
  POSIBLE: 2,
  MUY_PROBABLE: 3,
  CONFIRMADO: 4,
};

/** Fuentes que nunca sirven como prueba: árboles de terceros y relatos orales. */
export function esFuenteSoloPista(f: Fuente): boolean {
  return f.categoria === "arbol_publico" || f.categoria === "testimonio";
}

/** Solo el documento original, su imagen o una copia certificada permiten confirmar. */
export function esFuenteDirecta(f: Fuente): boolean {
  return (
    !esFuenteSoloPista(f) &&
    (f.formato === "original" || f.formato === "imagen_de_original" || f.formato === "copia_certificada")
  );
}

export interface ResultadoValidacion {
  ok: boolean;
  nivelMaximo: NivelEvidencia;
  motivo?: string;
}

export function nivelMaximoPermitido(
  citas: Afirmacion["citas"],
  fuentesPorId: Map<string, Fuente>,
): { nivel: NivelEvidencia; motivo: string } {
  const fuentes = citas
    .map((c) => ({ cita: c, fuente: fuentesPorId.get(c.fuenteId) }))
    .filter((x): x is { cita: Afirmacion["citas"][number]; fuente: Fuente } => !!x.fuente);

  const directasConTranscripcion = fuentes.filter(
    (x) => esFuenteDirecta(x.fuente) && (x.cita.transcripcion ?? "").trim().length > 0,
  );
  if (directasConTranscripcion.length > 0) {
    return { nivel: "CONFIRMADO", motivo: "cita un documento original (o su imagen o copia certificada) con transcripción literal" };
  }

  const independientes = new Set(
    fuentes.filter((x) => !esFuenteSoloPista(x.fuente)).map((x) => x.fuente.id),
  );
  if (independientes.size >= 2) {
    return {
      nivel: "MUY_PROBABLE",
      motivo: "hay dos o más fuentes independientes que no son árboles ni testimonios",
    };
  }

  if (fuentes.length > 0) {
    return {
      nivel: "POSIBLE",
      motivo:
        "para MUY_PROBABLE hacen falta dos fuentes independientes que no sean árboles públicos ni testimonios; para CONFIRMADO, un original, su imagen o una copia certificada, con transcripción literal",
    };
  }

  return { nivel: "NO_VERIFICADO", motivo: "no tiene ninguna fuente citada" };
}

/**
 * Comprueba que el nivel pedido no supere lo que las citas permiten.
 * CONTRADICHO siempre se admite: marcar un conflicto nunca exagera la certeza,
 * pero exige al menos una cita que muestre la evidencia incompatible.
 */
export function validarNivel(
  pedido: NivelEvidencia,
  citas: Afirmacion["citas"],
  fuentesPorId: Map<string, Fuente>,
): ResultadoValidacion {
  const faltantes = citas.filter((c) => !fuentesPorId.has(c.fuenteId)).map((c) => c.fuenteId);
  if (faltantes.length > 0) {
    return {
      ok: false,
      nivelMaximo: "NO_VERIFICADO",
      motivo: `las citas nombran fuentes que no existen: ${faltantes.join(", ")}. Registra la fuente primero.`,
    };
  }
  const { nivel, motivo } = nivelMaximoPermitido(citas, fuentesPorId);
  if (pedido === "CONTRADICHO") {
    return citas.length > 0
      ? { ok: true, nivelMaximo: nivel }
      : {
          ok: false,
          nivelMaximo: nivel,
          motivo: "CONTRADICHO necesita citar la fuente que contradice la afirmación",
        };
  }
  if (RANGO[pedido] <= RANGO[nivel]) return { ok: true, nivelMaximo: nivel };
  return {
    ok: false,
    nivelMaximo: nivel,
    motivo: `el nivel ${pedido} no está respaldado: el máximo con estas citas es ${nivel} (${motivo}).`,
  };
}

export function esRespaldada(nivel: NivelEvidencia): boolean {
  return nivel === "CONFIRMADO" || nivel === "MUY_PROBABLE";
}

export function compararNivel(a: NivelEvidencia, b: NivelEvidencia): number {
  return RANGO[a] - RANGO[b];
}
