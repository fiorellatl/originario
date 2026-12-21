import { compararNivel, esRespaldada } from "./evidencia.js";
import { nombreCompleto } from "./expediente.js";
import { seTrataComoViva } from "./privacidad.js";
import type { Afirmacion, DatosExpediente, NivelEvidencia } from "./tipos.js";

/**
 * Árbol calculado: solo entran las relaciones CONFIRMADO o MUY_PROBABLE.
 * Lo demás aparece en `relacionesPendientes`, nunca como hecho.
 */

export interface EventoResumen {
  fecha?: string;
  lugar?: string;
  nivel: NivelEvidencia;
  afirmacionId: string;
}

export interface NodoArbol {
  personaId: string;
  nombre: string;
  privada: boolean;
  generacion: number;
  padre?: { personaId: string; nivel: NivelEvidencia; afirmacionId: string };
  madre?: { personaId: string; nivel: NivelEvidencia; afirmacionId: string };
  nacimiento?: EventoResumen;
  defuncion?: EventoResumen;
}

export interface Arbol {
  raizId: string;
  nodos: NodoArbol[];
  relacionesPendientes: Afirmacion[];
}

/** El evento mejor respaldado de un tipo (y, a igual nivel, el primero registrado). */
function mejorEvento(datos: DatosExpediente, personaId: string, tipos: Afirmacion["tipo"][]): EventoResumen | undefined {
  const candidatos = datos.afirmaciones
    .filter((a) => a.sujetoId === personaId && tipos.includes(a.tipo) && a.nivel !== "CONTRADICHO")
    .sort((a, b) => compararNivel(b.nivel, a.nivel));
  const a = candidatos[0];
  return a ? { fecha: a.fecha, lugar: a.lugar, nivel: a.nivel, afirmacionId: a.id } : undefined;
}

/**
 * Progenitor sin rivales. Por defecto solo cuentan relaciones respaldadas; con
 * `incluirNoRespaldadas` entran también POSIBLE y NO_VERIFICADO (nunca CONTRADICHO),
 * para dibujarlas con su indicador de confianza.
 */
function progenitor(datos: DatosExpediente, hijoId: string, tipo: "padre_de" | "madre_de", incluirNoRespaldadas = false) {
  const rels = datos.afirmaciones.filter(
    (a) =>
      a.tipo === tipo &&
      a.objetoId === hijoId &&
      a.nivel !== "CONTRADICHO" &&
      (incluirNoRespaldadas || esRespaldada(a.nivel)),
  );
  const candidatos = new Set(rels.map((r) => r.sujetoId));
  if (candidatos.size !== 1) return undefined; // 0 = sin dato, 2+ = conflicto: queda como pendiente
  const mejor = rels.sort((a, b) => compararNivel(b.nivel, a.nivel))[0]!;
  return { personaId: mejor.sujetoId, nivel: mejor.nivel, afirmacionId: mejor.id };
}

export function construirArbol(
  datos: DatosExpediente,
  raizId = datos.raizId,
  maxGeneraciones = 12,
  opciones: { incluirNoRespaldadas?: boolean } = {},
): Arbol {
  if (!raizId) throw new Error("el expediente no tiene persona raíz");
  const nodos: NodoArbol[] = [];
  const visitados = new Set<string>();
  const cola: Array<{ id: string; generacion: number }> = [{ id: raizId, generacion: 0 }];

  while (cola.length > 0) {
    const { id, generacion } = cola.shift()!;
    if (visitados.has(id) || generacion > maxGeneraciones) continue;
    visitados.add(id);
    const persona = datos.personas.find((p) => p.id === id);
    if (!persona) continue;
    const padre = progenitor(datos, id, "padre_de", opciones.incluirNoRespaldadas);
    const madre = progenitor(datos, id, "madre_de", opciones.incluirNoRespaldadas);
    nodos.push({
      personaId: id,
      nombre: nombreCompleto(persona),
      privada: seTrataComoViva(persona, datos),
      generacion,
      padre,
      madre,
      nacimiento: mejorEvento(datos, id, ["nacimiento", "bautismo"]),
      defuncion: mejorEvento(datos, id, ["defuncion", "sepultura"]),
    });
    if (padre) cola.push({ id: padre.personaId, generacion: generacion + 1 });
    if (madre) cola.push({ id: madre.personaId, generacion: generacion + 1 });
  }

  const enArbol = new Set(
    nodos.flatMap((n) => [n.padre?.afirmacionId, n.madre?.afirmacionId]).filter((x): x is string => !!x),
  );
  const relacionesPendientes = datos.afirmaciones.filter(
    (a) => (a.tipo === "padre_de" || a.tipo === "madre_de") && !enArbol.has(a.id),
  );

  return { raizId, nodos, relacionesPendientes };
}
