import { randomUUID } from "node:crypto";
import { validarNivel } from "./evidencia.js";
import type {
  Afirmacion,
  Contradiccion,
  DatosExpediente,
  Fuente,
  Hipotesis,
  Pendiente,
  Persona,
} from "./tipos.js";
import { TIPOS_RELACION } from "./tipos.js";

export class ErrorExpediente extends Error {}

/** Normaliza un nombre para comparar: sin tildes, minúsculas, espacios simples. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-zñ0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function nombreCompleto(p: Persona): string {
  return [p.nombres, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(" ");
}

function nuevoId(prefijo: string): string {
  return `${prefijo}_${randomUUID().slice(0, 8)}`;
}

/**
 * El expediente de una investigación. Todas las escrituras pasan por aquí,
 * así las reglas de evidencia se aplican igual al agente y a la interfaz.
 */
export class Expediente {
  readonly datos: DatosExpediente;

  constructor(datos?: Partial<DatosExpediente>) {
    this.datos = {
      version: 1,
      titulo: datos?.titulo ?? "Investigación familiar",
      raizId: datos?.raizId,
      personas: datos?.personas ?? [],
      fuentes: datos?.fuentes ?? [],
      afirmaciones: datos?.afirmaciones ?? [],
      hipotesis: datos?.hipotesis ?? [],
      contradicciones: datos?.contradicciones ?? [],
      pendientes: datos?.pendientes ?? [],
      limites: datos?.limites ?? [],
    };
  }

  static desdeJSON(texto: string): Expediente {
    const datos = JSON.parse(texto) as DatosExpediente;
    if (datos.version !== 1) throw new ErrorExpediente(`versión de expediente desconocida: ${datos.version}`);
    return new Expediente(datos);
  }

  aJSON(): string {
    return JSON.stringify(this.datos, null, 2);
  }

  fuentesPorId(): Map<string, Fuente> {
    return new Map(this.datos.fuentes.map((f) => [f.id, f]));
  }

  persona(id: string): Persona | undefined {
    return this.datos.personas.find((p) => p.id === id);
  }

  /** Personas con el mismo nombre normalizado o con una variante en común. */
  posiblesHomonimos(nombres: string, apellidoPaterno: string, apellidoMaterno?: string): Persona[] {
    const clave = normalizar([nombres, apellidoPaterno].join(" "));
    const materno = apellidoMaterno ? normalizar(apellidoMaterno) : undefined;
    return this.datos.personas.filter((p) => {
      const misma = normalizar([p.nombres, p.apellidoPaterno].join(" ")) === clave;
      const variante = p.variantes.some((v) => normalizar(v) === clave);
      if (!misma && !variante) return false;
      // Si los dos tienen apellido materno y difieren, no son la misma persona por nombre.
      if (materno && p.apellidoMaterno && normalizar(p.apellidoMaterno) !== materno) return false;
      return true;
    });
  }

  /**
   * Registra una persona. Si ya hay alguien con el mismo nombre, exige decir
   * explícitamente que es otra persona: nunca se fusionan perfiles por nombre.
   */
  agregarPersona(
    p: Omit<Persona, "id" | "variantes"> & { variantes?: string[] },
    opciones: { esPersonaDistinta?: boolean } = {},
  ): Persona {
    const candidatos = this.posiblesHomonimos(p.nombres, p.apellidoPaterno, p.apellidoMaterno);
    if (candidatos.length > 0 && !opciones.esPersonaDistinta) {
      throw new ErrorExpediente(
        `ya existe alguien con ese nombre: ${candidatos
          .map((c) => `${c.id} (${nombreCompleto(c)})`)
          .join(", ")}. Usa ese id si es la misma persona, o vuelve a registrar con es_persona_distinta=true y explica en notas por qué es otra.`,
      );
    }
    const persona: Persona = { ...p, variantes: p.variantes ?? [], id: nuevoId("per") };
    this.datos.personas.push(persona);
    return persona;
  }

  /**
   * Corrige o completa los datos de una persona (por ejemplo, el nombre de pila
   * que faltaba). Las variantes y notas se suman; no se borran.
   */
  actualizarPersona(
    id: string,
    cambios: Partial<Pick<Persona, "nombres" | "apellidoPaterno" | "apellidoMaterno" | "sexo" | "viva">> & {
      variantesNuevas?: string[];
      nota?: string;
    },
  ): Persona {
    const p = this.persona(id);
    if (!p) throw new ErrorExpediente(`no existe la persona ${id}`);
    const anterior = nombreCompleto(p);
    const { variantesNuevas, nota, ...campos } = cambios;
    for (const [k, v] of Object.entries(campos)) if (v !== undefined) (p as unknown as Record<string, unknown>)[k] = v;
    const actual = nombreCompleto(p);
    const variantes = [...(variantesNuevas ?? []), ...(anterior !== actual && !anterior.startsWith("(") ? [anterior] : [])];
    for (const v of variantes) if (!p.variantes.includes(v)) p.variantes.push(v);
    if (nota) p.notas = p.notas ? `${p.notas}\n${nota}` : nota;
    return p;
  }

  agregarFuente(f: Omit<Fuente, "id">): Fuente {
    if (f.url) {
      const existente = this.datos.fuentes.find(
        (x) => x.url === f.url && x.signatura === f.signatura && x.formato === f.formato,
      );
      if (existente) return existente;
    }
    const fuente: Fuente = { ...f, id: nuevoId("fue") };
    this.datos.fuentes.push(fuente);
    return fuente;
  }

  agregarAfirmacion(a: Omit<Afirmacion, "id">): Afirmacion {
    if (!this.persona(a.sujetoId)) throw new ErrorExpediente(`no existe la persona ${a.sujetoId}`);
    const esRelacion = TIPOS_RELACION.includes(a.tipo);
    if (esRelacion) {
      if (!a.objetoId || !this.persona(a.objetoId)) {
        throw new ErrorExpediente(`la relación ${a.tipo} necesita un objeto_id que exista`);
      }
      if (a.objetoId === a.sujetoId) throw new ErrorExpediente("una persona no puede relacionarse consigo misma");
    } else if (a.objetoId) {
      throw new ErrorExpediente(`objeto_id solo se usa en relaciones (${TIPOS_RELACION.join(", ")})`);
    }
    const v = validarNivel(a.nivel, a.citas, this.fuentesPorId());
    if (!v.ok) throw new ErrorExpediente(v.motivo ?? "nivel no permitido");
    const afirmacion: Afirmacion = { ...a, id: nuevoId("afi") };
    this.datos.afirmaciones.push(afirmacion);
    return afirmacion;
  }

  /** Cambia el nivel de una afirmación, sumando citas nuevas si las hay. */
  actualizarNivel(
    id: string,
    nivel: Afirmacion["nivel"],
    razonamiento: string,
    citasNuevas: Afirmacion["citas"] = [],
  ): Afirmacion {
    const a = this.datos.afirmaciones.find((x) => x.id === id);
    if (!a) throw new ErrorExpediente(`no existe la afirmación ${id}`);
    const citas = [...a.citas, ...citasNuevas];
    const v = validarNivel(nivel, citas, this.fuentesPorId());
    if (!v.ok) throw new ErrorExpediente(v.motivo ?? "nivel no permitido");
    a.nivel = nivel;
    a.citas = citas;
    a.razonamiento = `${a.razonamiento}\n[actualización] ${razonamiento}`;
    return a;
  }

  agregarHipotesis(h: Omit<Hipotesis, "id" | "estado">): Hipotesis {
    const hip: Hipotesis = { ...h, estado: "abierta", id: nuevoId("hip") };
    this.datos.hipotesis.push(hip);
    return hip;
  }

  agregarContradiccion(c: Omit<Contradiccion, "id">): Contradiccion {
    for (const id of c.afirmacionesIds) {
      if (!this.datos.afirmaciones.some((a) => a.id === id)) {
        throw new ErrorExpediente(`no existe la afirmación ${id}`);
      }
    }
    const con: Contradiccion = { ...c, id: nuevoId("con") };
    this.datos.contradicciones.push(con);
    return con;
  }

  agregarPendiente(p: Omit<Pendiente, "id">): Pendiente {
    const pen: Pendiente = { ...p, id: nuevoId("pen") };
    this.datos.pendientes.push(pen);
    return pen;
  }

  agregarLimite(texto: string): void {
    if (!this.datos.limites.includes(texto)) this.datos.limites.push(texto);
  }
}
