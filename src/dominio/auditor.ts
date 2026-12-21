import { esRespaldada } from "./evidencia.js";
import { normalizar, nombreCompleto } from "./expediente.js";
import { anioAproximado, rangoDeAnios, rangosIncompatibles } from "./fechas.js";
import type { Afirmacion, DatosExpediente } from "./tipos.js";

/**
 * Auditor determinista: revisa el expediente completo y señala problemas.
 * No corrige nada por su cuenta; sus alertas vuelven al agente y a la persona.
 */

export interface Alerta {
  tipo:
    | "contradiccion_fechas"
    | "contradiccion_lugares"
    | "cronologia_imposible"
    | "edad_improbable"
    | "posible_homonimo"
    | "padres_multiples"
    | "relacion_sin_respaldo"
    | "afirmacion_sin_fuente";
  gravedad: "alta" | "media" | "baja";
  mensaje: string;
  personasIds: string[];
  afirmacionesIds: string[];
}

const EVENTOS_UNICOS: Afirmacion["tipo"][] = ["nacimiento", "bautismo", "defuncion", "sepultura"];

function vigentes(datos: DatosExpediente): Afirmacion[] {
  return datos.afirmaciones.filter((a) => a.nivel !== "CONTRADICHO");
}

function nombre(datos: DatosExpediente, id: string): string {
  const p = datos.personas.find((x) => x.id === id);
  return p ? nombreCompleto(p) : id;
}

function lugarNormalizado(lugar?: string): string | undefined {
  if (!lugar) return undefined;
  // Compara solo la primera parte (ciudad o parroquia): "Chiclayo, Lambayeque, Perú" → "chiclayo".
  return normalizar(lugar.split(",")[0] ?? lugar);
}

function contradiccionesDeEventos(datos: DatosExpediente): Alerta[] {
  const alertas: Alerta[] = [];
  const porClave = new Map<string, Afirmacion[]>();
  for (const a of vigentes(datos)) {
    if (!EVENTOS_UNICOS.includes(a.tipo)) continue;
    const clave = `${a.sujetoId}|${a.tipo}`;
    porClave.set(clave, [...(porClave.get(clave) ?? []), a]);
  }
  for (const grupo of porClave.values()) {
    for (let i = 0; i < grupo.length; i++) {
      for (let j = i + 1; j < grupo.length; j++) {
        const a = grupo[i]!;
        const b = grupo[j]!;
        if (rangosIncompatibles(a.fecha, b.fecha)) {
          alertas.push({
            tipo: "contradiccion_fechas",
            gravedad: "alta",
            mensaje: `${a.tipo} de ${nombre(datos, a.sujetoId)}: "${a.fecha}" y "${b.fecha}" no pueden ser el mismo año. ¿Error de transcripción, otra persona o discrepancia real?`,
            personasIds: [a.sujetoId],
            afirmacionesIds: [a.id, b.id],
          });
        }
        const la = lugarNormalizado(a.lugar);
        const lb = lugarNormalizado(b.lugar);
        if (la && lb && la !== lb) {
          alertas.push({
            tipo: "contradiccion_lugares",
            gravedad: "media",
            mensaje: `${a.tipo} de ${nombre(datos, a.sujetoId)}: "${a.lugar}" frente a "${b.lugar}".`,
            personasIds: [a.sujetoId],
            afirmacionesIds: [a.id, b.id],
          });
        }
      }
    }
  }
  return alertas;
}

function primeraFecha(datos: DatosExpediente, personaId: string, tipos: Afirmacion["tipo"][]): Afirmacion | undefined {
  return vigentes(datos).find((a) => a.sujetoId === personaId && tipos.includes(a.tipo) && rangoDeAnios(a.fecha));
}

function cronologia(datos: DatosExpediente): Alerta[] {
  const alertas: Alerta[] = [];
  for (const p of datos.personas) {
    const nac = primeraFecha(datos, p.id, ["nacimiento", "bautismo"]);
    const def = primeraFecha(datos, p.id, ["defuncion", "sepultura"]);
    const rn = rangoDeAnios(nac?.fecha);
    const rd = rangoDeAnios(def?.fecha);
    if (rn && rd && rd.hasta < rn.desde) {
      alertas.push({
        tipo: "cronologia_imposible",
        gravedad: "alta",
        mensaje: `${nombreCompleto(p)} figura muerto/a (${def!.fecha}) antes de nacer (${nac!.fecha}).`,
        personasIds: [p.id],
        afirmacionesIds: [nac!.id, def!.id],
      });
    }
  }
  for (const rel of vigentes(datos)) {
    if ((rel.tipo !== "padre_de" && rel.tipo !== "madre_de") || !rel.objetoId) continue;
    const nacPadre = primeraFecha(datos, rel.sujetoId, ["nacimiento", "bautismo"]);
    const nacHijo = primeraFecha(datos, rel.objetoId, ["nacimiento", "bautismo"]);
    const ap = anioAproximado(nacPadre?.fecha);
    const ah = anioAproximado(nacHijo?.fecha);
    if (ap === undefined || ah === undefined) continue;
    const edad = ah - ap;
    const ids = [rel.id, nacPadre!.id, nacHijo!.id];
    if (edad <= 0) {
      alertas.push({
        tipo: "cronologia_imposible",
        gravedad: "alta",
        mensaje: `${nombre(datos, rel.sujetoId)} habría nacido después que su hijo/a ${nombre(datos, rel.objetoId)}.`,
        personasIds: [rel.sujetoId, rel.objetoId],
        afirmacionesIds: ids,
      });
    } else if (edad < 13 || (rel.tipo === "madre_de" && edad > 52) || edad > 75) {
      alertas.push({
        tipo: "edad_improbable",
        gravedad: "media",
        mensaje: `${nombre(datos, rel.sujetoId)} tendría unos ${edad} años al nacer ${nombre(datos, rel.objetoId)}. Revisar si es la misma persona.`,
        personasIds: [rel.sujetoId, rel.objetoId],
        afirmacionesIds: ids,
      });
    }
  }
  return alertas;
}

function homonimos(datos: DatosExpediente): Alerta[] {
  const alertas: Alerta[] = [];
  const porNombre = new Map<string, string[]>();
  for (const p of datos.personas) {
    const clave = normalizar(`${p.nombres} ${p.apellidoPaterno}`);
    porNombre.set(clave, [...(porNombre.get(clave) ?? []), p.id]);
  }
  for (const ids of porNombre.values()) {
    if (ids.length < 2) continue;
    alertas.push({
      tipo: "posible_homonimo",
      gravedad: "media",
      mensaje: `Hay ${ids.length} perfiles con el nombre "${nombre(datos, ids[0]!)}". No se fusionan sin evidencia: comparar fechas, lugares y padres.`,
      personasIds: ids,
      afirmacionesIds: [],
    });
  }
  return alertas;
}

function padresMultiples(datos: DatosExpediente): Alerta[] {
  const alertas: Alerta[] = [];
  for (const tipo of ["padre_de", "madre_de"] as const) {
    const porHijo = new Map<string, Afirmacion[]>();
    for (const a of vigentes(datos)) {
      if (a.tipo !== tipo || !a.objetoId) continue;
      porHijo.set(a.objetoId, [...(porHijo.get(a.objetoId) ?? []), a]);
    }
    for (const [hijo, rels] of porHijo) {
      const distintos = new Set(rels.map((r) => r.sujetoId));
      if (distintos.size < 2) continue;
      alertas.push({
        tipo: "padres_multiples",
        gravedad: "alta",
        mensaje: `${nombre(datos, hijo)} tiene ${distintos.size} candidatos a ${tipo === "padre_de" ? "padre" : "madre"}: ${[...distintos].map((id) => nombre(datos, id)).join(", ")}. Se muestran como hipótesis, no en el árbol.`,
        personasIds: [hijo, ...distintos],
        afirmacionesIds: rels.map((r) => r.id),
      });
    }
  }
  return alertas;
}

function respaldo(datos: DatosExpediente): Alerta[] {
  const alertas: Alerta[] = [];
  for (const a of vigentes(datos)) {
    if (a.citas.length === 0 && a.origen === "agente") {
      alertas.push({
        tipo: "afirmacion_sin_fuente",
        gravedad: "media",
        mensaje: `El agente registró "${a.tipo}" de ${nombre(datos, a.sujetoId)} sin citar fuente.`,
        personasIds: [a.sujetoId],
        afirmacionesIds: [a.id],
      });
    }
    if ((a.tipo === "padre_de" || a.tipo === "madre_de") && a.objetoId && !esRespaldada(a.nivel)) {
      alertas.push({
        tipo: "relacion_sin_respaldo",
        gravedad: "baja",
        mensaje: `${nombre(datos, a.sujetoId)} ${a.tipo === "padre_de" ? "padre" : "madre"} de ${nombre(datos, a.objetoId)} está en ${a.nivel}: falta un documento para incluirla en el árbol.`,
        personasIds: [a.sujetoId, a.objetoId],
        afirmacionesIds: [a.id],
      });
    }
  }
  return alertas;
}

export function auditar(datos: DatosExpediente): Alerta[] {
  const orden = { alta: 0, media: 1, baja: 2 };
  return [
    ...contradiccionesDeEventos(datos),
    ...cronologia(datos),
    ...homonimos(datos),
    ...padresMultiples(datos),
    ...respaldo(datos),
  ].sort((a, b) => orden[a.gravedad] - orden[b.gravedad]);
}
