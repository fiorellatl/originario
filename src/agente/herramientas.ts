import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { construirArbol } from "../dominio/arbol.js";
import { auditar } from "../dominio/auditor.js";
import { Expediente, nombreCompleto } from "../dominio/expediente.js";
import { seTrataComoViva } from "../dominio/privacidad.js";
import {
  CATEGORIAS_FUENTE,
  FORMATOS_FUENTE,
  NIVELES,
  TIPOS_AFIRMACION,
} from "../dominio/tipos.js";
import type { ClienteFamilySearch } from "./familysearch.js";
import { buscarEnWikiTree } from "./wikitree.js";

/**
 * Herramientas propias del investigador. Cada una valida su entrada con zod
 * y escribe en el expediente a través de sus reglas.
 */

/** Acepta "Alta", " alta " o "prioridad alta": el modelo a veces escribe así. */
function opcion<const T extends readonly [string, ...string[]]>(valores: T) {
  return z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toLowerCase().replace(/^prioridad\s+/, "").replace(/\s+/g, "_") : v),
    z.enum(valores),
  );
}

const cita = z
  .object({
    fuente_id: z.string().describe("id devuelto por registrar_fuente"),
    transcripcion: z.string().optional().describe("Fragmento literal del documento que respalda la afirmación"),
    traduccion: z.string().optional(),
    ubicacion: z.string().optional().describe("Folio, página, número de acta o entrada"),
  })
  .strict();

const esquemas = {
  leer_expediente: z
    .object({})
    .strict()
    .describe(
      "Devuelve el expediente actual: personas, afirmaciones con su nivel, fuentes, hipótesis, contradicciones, pendientes y las alertas del auditor. Úsalo al empezar y después de cada tanda de registros.",
    ),
  registrar_persona: z
    .object({
      nombres: z.string(),
      apellido_paterno: z.string(),
      apellido_materno: z.string().optional(),
      variantes: z.array(z.string()).optional().describe("Otras grafías encontradas en documentos"),
      sexo: z.enum(["M", "F"]).optional(),
      viva: z.boolean().nullable().optional().describe("true, false, o null si no se sabe"),
      notas: z.string().optional(),
      es_persona_distinta: z
        .boolean()
        .optional()
        .describe("Solo si ya existe alguien con el mismo nombre y tienes evidencia de que es otra persona; explica por qué en notas"),
    })
    .strict()
    .describe("Agrega una persona al expediente. Rechaza homónimos salvo que digas explícitamente que es otra persona."),
  actualizar_persona: z
    .object({
      persona_id: z.string(),
      nombres: z.string().optional(),
      apellido_paterno: z.string().optional(),
      apellido_materno: z.string().optional(),
      sexo: z.enum(["M", "F"]).optional(),
      viva: z.boolean().nullable().optional(),
      variantes_nuevas: z.array(z.string()).optional(),
      nota: z.string().optional().describe("De dónde sale el cambio: testimonio, documento, etc."),
    })
    .strict()
    .describe("Completa o corrige los datos de una persona ya registrada (por ejemplo, el nombre de pila que faltaba). Explica en nota de dónde sale el dato."),
  registrar_fuente: z
    .object({
      titulo: z.string().describe("Descripción precisa: 'Partida de bautismo de X, parroquia Y, 1928'"),
      categoria: z.enum(CATEGORIAS_FUENTE),
      formato: z
        .enum(FORMATOS_FUENTE)
        .describe("Qué viste realmente. imagen_de_original solo si viste la imagen del documento; si viste una ficha o un índice, dilo."),
      institucion: z.string().optional(),
      archivo: z.string().optional(),
      pais: z.string().optional(),
      localidad: z.string().optional(),
      fecha_documento: z.string().optional().describe("Formato GEDCOM: '25 JAN 1928', 'ABT 1928'"),
      signatura: z.string().optional().describe("Signatura, libro, folio, número de microfilm o identificador"),
      url: z.string().optional(),
      observaciones: z.string().optional().describe("Fiabilidad, legibilidad, quién informó el dato"),
      reservada: z
        .boolean()
        .optional()
        .describe("true si toca un trámite legal en curso, datos de vivos u otro asunto delicado: no aparecerá en el dossier"),
    })
    .strict()
    .describe("Registra una fuente consultada. Devuelve su id para citarla."),
  registrar_afirmacion: z
    .object({
      tipo: z.enum(TIPOS_AFIRMACION),
      sujeto_id: z.string(),
      objeto_id: z
        .string()
        .optional()
        .describe("Solo en padre_de, madre_de, conyuge_de. 'A padre_de B': sujeto A, objeto B"),
      fecha: z.string().optional().describe("Formato GEDCOM: '25 JAN 1928', 'ABT 1928', 'BET 1927 AND 1928'"),
      lugar: z.string().optional().describe("Del más pequeño al más grande: 'Chiclayo, Lambayeque, Perú'"),
      valor: z.string().optional().describe("Para ocupacion, residencia u otro"),
      nivel: z.enum(NIVELES),
      razonamiento: z.string().describe("Por qué este registro corresponde a esta persona y por qué este nivel"),
      citas: z.array(cita),
    })
    .strict()
    .describe("Registra un hecho o una relación con su nivel de evidencia y sus citas."),
  actualizar_nivel: z
    .object({
      afirmacion_id: z.string(),
      nivel: z.enum(NIVELES),
      razonamiento: z.string(),
      citas_nuevas: z.array(cita).optional(),
    })
    .strict()
    .describe("Sube o baja el nivel de una afirmación cuando aparece evidencia nueva."),
  registrar_hipotesis: z
    .object({
      descripcion: z.string(),
      personas_ids: z.array(z.string()),
      evidencia_para_confirmar: z.string(),
      evidencia_para_descartar: z.string(),
    })
    .strict()
    .describe("Registra una hipótesis abierta y qué evidencia la confirmaría o descartaría."),
  registrar_contradiccion: z
    .object({
      afirmaciones_ids: z.array(z.string()).min(2),
      descripcion: z.string(),
      explicacion_posible: z.string().optional().describe("Error de transcripción, otra persona, edad declarada por terceros, etc."),
    })
    .strict()
    .describe("Registra que dos o más afirmaciones no pueden ser ciertas a la vez."),
  registrar_pendiente: z
    .object({
      tipo: opcion(["busqueda_manual", "consulta_archivo", "entrevista", "busqueda_agente"]),
      descripcion: z.string(),
      detalle: z.string().optional().describe("Colección, archivo, contacto o preguntas exactas"),
      prioridad: opcion(["alta", "media", "baja"]).describe("Una de: alta, media, baja (en minúsculas)"),
    })
    .strict()
    .describe("Registra un próximo paso: una búsqueda que la familia debe hacer con su cuenta, un archivo a consultar o una pregunta para un familiar."),
  registrar_limite: z
    .object({ descripcion: z.string() })
    .strict()
    .describe("Registra algo que no se pudo consultar y por qué."),
  buscar_wikitree: z
    .object({
      apellido: z.string(),
      nombre: z.string().optional(),
      fecha_nacimiento: z.string().optional().describe("AAAA o AAAA-MM-DD"),
      lugar_nacimiento: z.string().optional(),
      nombre_padre: z.string().optional(),
      apellido_padre: z.string().optional(),
      nombre_madre: z.string().optional(),
      apellido_madre: z.string().optional(),
    })
    .strict()
    .describe("Busca perfiles públicos en WikiTree, un árbol colaborativo. Sirve como pista: si lo citas, regístralo como fuente arbol_publico."),
  buscar_familysearch_arbol: z
    .object({
      apellido: z.string(),
      nombre: z.string().optional(),
      sexo: z.enum(["M", "F"]).optional(),
      fecha_nacimiento: z.string().optional().describe("Año o fecha, p. ej. 1928 o 25 January 1928"),
      lugar_nacimiento: z.string().optional(),
      fecha_defuncion: z.string().optional(),
      lugar_defuncion: z.string().optional(),
      nombre_padre: z.string().optional(),
      apellido_padre: z.string().optional(),
      nombre_madre: z.string().optional(),
      apellido_madre: z.string().optional(),
      nombre_conyuge: z.string().optional(),
      apellido_conyuge: z.string().optional(),
    })
    .strict()
    .describe(
      "Busca personas en el Family Tree de FamilySearch con la cuenta de la familia. Es un árbol colaborativo: solo pista (fuente arbol_publico). Usa el id devuelto en ver_registros_familysearch.",
    ),
  ver_registros_familysearch: z
    .object({ persona_id: z.string().describe("Id de FamilySearch, p. ej. KWCB-9XY") })
    .strict()
    .describe(
      "Lista los registros históricos que FamilySearch relaciona con una persona de su árbol: solo título, confianza y enlace. No puedes leer el registro: para cada uno relevante, registra un pendiente busqueda_manual con el enlace para que la familia lo abra y te traiga una captura o transcripción.",
    ),
} as const;

export interface ContextoHerramientas {
  familySearch?: ClienteFamilySearch;
}

const SOLO_FAMILYSEARCH = new Set(["buscar_familysearch_arbol", "ver_registros_familysearch"]);

export type NombreHerramienta = keyof typeof esquemas;

export function definicionesHerramientas(ctx: ContextoHerramientas = {}): Anthropic.Beta.Messages.BetaTool[] {
  return Object.entries(esquemas)
    .filter(([name]) => ctx.familySearch || !SOLO_FAMILYSEARCH.has(name))
    .map(([name, schema]) => {
    const { $schema: _omitido, ...input_schema } = z.toJSONSchema(schema) as Record<string, unknown>;
    return {
      name,
      description: schema.description ?? name,
      input_schema: input_schema as Anthropic.Beta.Messages.BetaTool.InputSchema,
      eager_input_streaming: true,
    };
  });
}

function citas(lista: z.infer<typeof cita>[] | undefined) {
  return (lista ?? []).map((c) => ({
    fuenteId: c.fuente_id,
    transcripcion: c.transcripcion,
    traduccion: c.traduccion,
    ubicacion: c.ubicacion,
  }));
}

/** Resumen compacto del expediente para el agente, sin datos de personas vivas. */
export function resumenExpediente(e: Expediente): string {
  const d = e.datos;
  const privada = new Set(d.personas.filter((p) => seTrataComoViva(p, d)).map((p) => p.id));
  const nombre = (id?: string) => {
    const p = id ? e.persona(id) : undefined;
    return p ? `${nombreCompleto(p)} [${p.id}]` : id ?? "";
  };
  let arbol: string[] = [];
  if (d.raizId) {
    arbol = construirArbol(d).nodos.map(
      (n) =>
        `${"  ".repeat(n.generacion)}${n.nombre} [${n.personaId}]${n.privada ? " (viva, privada)" : ""}${n.nacimiento ? ` n. ${n.nacimiento.fecha ?? "?"} ${n.nacimiento.lugar ?? ""} (${n.nacimiento.nivel})` : ""}${n.defuncion ? ` f. ${n.defuncion.fecha ?? "?"} (${n.defuncion.nivel})` : ""}`,
    );
  }
  const bloques = [
    `## Árbol respaldado (solo relaciones CONFIRMADO o MUY_PROBABLE)\n${arbol.join("\n") || "(vacío)"}`,
    `## Personas\n${d.personas
      .map((p) => `- ${nombre(p.id)}${privada.has(p.id) ? " (viva, privada)" : ""}${p.variantes.length ? ` · variantes: ${p.variantes.join(", ")}` : ""}${p.notas ? ` · ${p.notas}` : ""}`)
      .join("\n")}`,
    `## Afirmaciones\n${d.afirmaciones
      .map(
        (a) =>
          `- [${a.id}] ${a.nivel} · ${a.tipo} · ${nombre(a.sujetoId)}${a.objetoId ? ` → ${nombre(a.objetoId)}` : ""}${a.fecha ? ` · ${a.fecha}` : ""}${a.lugar ? ` · ${a.lugar}` : ""}${a.valor ? ` · ${a.valor}` : ""} · fuentes: ${a.citas.map((c) => c.fuenteId).join(", ") || "ninguna"} · origen: ${a.origen}`,
      )
      .join("\n")}`,
    `## Fuentes\n${d.fuentes.map((f) => `- [${f.id}] ${f.titulo} · ${f.categoria} · ${f.formato}${f.url ? ` · ${f.url}` : ""}`).join("\n") || "(ninguna)"}`,
    `## Hipótesis\n${d.hipotesis.map((h) => `- [${h.id}] (${h.estado}) ${h.descripcion}`).join("\n") || "(ninguna)"}`,
    `## Contradicciones\n${d.contradicciones.map((c) => `- [${c.id}] ${c.descripcion}`).join("\n") || "(ninguna)"}`,
    `## Pendientes\n${d.pendientes.map((p) => `- (${p.prioridad}) ${p.tipo}: ${p.descripcion}`).join("\n") || "(ninguno)"}`,
    `## Alertas del auditor\n${auditar(d).map((a) => `- (${a.gravedad}) ${a.mensaje}`).join("\n") || "(ninguna)"}`,
  ];
  return bloques.join("\n\n");
}

export interface ResultadoHerramienta {
  contenido: string;
  error: boolean;
}

export async function ejecutarHerramienta(
  e: Expediente,
  nombre: string,
  entrada: unknown,
  ctx: ContextoHerramientas = {},
): Promise<ResultadoHerramienta> {
  if (!(nombre in esquemas) || (SOLO_FAMILYSEARCH.has(nombre) && !ctx.familySearch)) return { contenido: `Herramienta desconocida: ${nombre}`, error: true };
  const esquema = esquemas[nombre as NombreHerramienta];
  const parseado = esquema.safeParse(entrada);
  if (!parseado.success) {
    return { contenido: `Entrada inválida: ${z.prettifyError(parseado.error)}`, error: true };
  }
  const x = parseado.data as Record<string, any>;
  try {
    switch (nombre as NombreHerramienta) {
      case "leer_expediente":
        return { contenido: resumenExpediente(e), error: false };
      case "registrar_persona": {
        const p = e.agregarPersona(
          {
            nombres: x.nombres,
            apellidoPaterno: x.apellido_paterno,
            apellidoMaterno: x.apellido_materno,
            variantes: x.variantes,
            sexo: x.sexo,
            viva: x.viva ?? null,
            notas: x.notas,
          },
          { esPersonaDistinta: x.es_persona_distinta },
        );
        return { contenido: `Persona registrada: ${p.id}`, error: false };
      }
      case "actualizar_persona": {
        const p = e.actualizarPersona(x.persona_id, {
          nombres: x.nombres,
          apellidoPaterno: x.apellido_paterno,
          apellidoMaterno: x.apellido_materno,
          sexo: x.sexo,
          viva: x.viva,
          variantesNuevas: x.variantes_nuevas,
          nota: x.nota,
        });
        return { contenido: `Persona actualizada: ${nombreCompleto(p)} [${p.id}]`, error: false };
      }
      case "registrar_fuente": {
        const f = e.agregarFuente({
          titulo: x.titulo,
          categoria: x.categoria,
          formato: x.formato,
          institucion: x.institucion,
          archivo: x.archivo,
          pais: x.pais,
          localidad: x.localidad,
          fechaDocumento: x.fecha_documento,
          fechaConsulta: new Date().toISOString().slice(0, 10),
          signatura: x.signatura,
          url: x.url,
          observaciones: x.observaciones,
          reservada: x.reservada || undefined,
        });
        return { contenido: `Fuente registrada: ${f.id}`, error: false };
      }
      case "registrar_afirmacion": {
        const a = e.agregarAfirmacion({
          tipo: x.tipo,
          sujetoId: x.sujeto_id,
          objetoId: x.objeto_id,
          fecha: x.fecha,
          lugar: x.lugar,
          valor: x.valor,
          nivel: x.nivel,
          razonamiento: x.razonamiento,
          citas: citas(x.citas),
          origen: "agente",
        });
        return { contenido: `Afirmación registrada: ${a.id} (${a.nivel})`, error: false };
      }
      case "actualizar_nivel": {
        const a = e.actualizarNivel(x.afirmacion_id, x.nivel, x.razonamiento, citas(x.citas_nuevas));
        return { contenido: `Afirmación ${a.id} ahora en ${a.nivel}`, error: false };
      }
      case "registrar_hipotesis": {
        const h = e.agregarHipotesis({
          descripcion: x.descripcion,
          personasIds: x.personas_ids,
          evidenciaParaConfirmar: x.evidencia_para_confirmar,
          evidenciaParaDescartar: x.evidencia_para_descartar,
        });
        return { contenido: `Hipótesis registrada: ${h.id}`, error: false };
      }
      case "registrar_contradiccion": {
        const c = e.agregarContradiccion({
          afirmacionesIds: x.afirmaciones_ids,
          descripcion: x.descripcion,
          explicacionPosible: x.explicacion_posible,
        });
        return { contenido: `Contradicción registrada: ${c.id}`, error: false };
      }
      case "registrar_pendiente": {
        const p = e.agregarPendiente({ tipo: x.tipo, descripcion: x.descripcion, detalle: x.detalle, prioridad: x.prioridad });
        return { contenido: `Pendiente registrado: ${p.id}`, error: false };
      }
      case "registrar_limite":
        e.agregarLimite(x.descripcion);
        return { contenido: "Límite registrado", error: false };
      case "buscar_wikitree": {
        const r = await buscarEnWikiTree({
          apellido: x.apellido,
          nombre: x.nombre,
          fechaNacimiento: x.fecha_nacimiento,
          lugarNacimiento: x.lugar_nacimiento,
          nombrePadre: x.nombre_padre,
          apellidoPadre: x.apellido_padre,
          nombreMadre: x.nombre_madre,
          apellidoMadre: x.apellido_madre,
        });
        return {
          contenido: JSON.stringify({ aviso: "WikiTree es un árbol colaborativo: úsalo como pista, no como prueba.", ...r }),
          error: false,
        };
      }
      case "buscar_familysearch_arbol": {
        const personas = await ctx.familySearch!.buscarEnArbol({
          apellido: x.apellido,
          nombre: x.nombre,
          sexo: x.sexo,
          fechaNacimiento: x.fecha_nacimiento,
          lugarNacimiento: x.lugar_nacimiento,
          fechaDefuncion: x.fecha_defuncion,
          lugarDefuncion: x.lugar_defuncion,
          nombrePadre: x.nombre_padre,
          apellidoPadre: x.apellido_padre,
          nombreMadre: x.nombre_madre,
          apellidoMadre: x.apellido_madre,
          nombreConyuge: x.nombre_conyuge,
          apellidoConyuge: x.apellido_conyuge,
        });
        return {
          contenido: JSON.stringify({
            aviso: "Family Tree de FamilySearch: árbol colaborativo, úsalo como pista. Compara fechas, lugares y padres antes de identificar a alguien.",
            total: personas.length,
            personas,
          }),
          error: false,
        };
      }
      case "ver_registros_familysearch": {
        const registros = await ctx.familySearch!.coincidenciasEnRegistros(x.persona_id);
        return {
          contenido: JSON.stringify({
            aviso: "Solo ves el título de cada registro. No es evidencia hasta que la familia lo abra y aporte la imagen o la transcripción.",
            total: registros.length,
            registros,
          }),
          error: false,
        };
      }
    }
  } catch (err) {
    return { contenido: err instanceof Error ? err.message : String(err), error: true };
  }
}
