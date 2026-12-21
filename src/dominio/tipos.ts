/**
 * Modelo de datos del expediente genealógico.
 *
 * Principio central: el árbol no se guarda como dato. Se calcula a partir de
 * afirmaciones, y cada afirmación lleva su nivel de evidencia y sus citas.
 */

export const NIVELES = [
  "CONFIRMADO",
  "MUY_PROBABLE",
  "POSIBLE",
  "NO_VERIFICADO",
  "CONTRADICHO",
] as const;
export type NivelEvidencia = (typeof NIVELES)[number];

/** Qué clase de documento o recurso es la fuente. */
export const CATEGORIAS_FUENTE = [
  "registro_civil",
  "parroquial",
  "notarial",
  "censo",
  "migratorio",
  "militar",
  "judicial",
  "periodico",
  "documento_familiar",
  "bibliografia",
  "arbol_publico",
  "testimonio",
  "otro",
] as const;
export type CategoriaFuente = (typeof CATEGORIAS_FUENTE)[number];

/**
 * Qué se vio realmente. Distingue el documento original de sus copias,
 * índices y fichas de catálogo: solo un original, su imagen o una copia
 * certificada por la institución confirman.
 */
export const FORMATOS_FUENTE = [
  "original",
  "imagen_de_original",
  /** Copia o extracto certificado por la institución que custodia el registro (RENIEC, municipalidad, parroquia). */
  "copia_certificada",
  "transcripcion",
  "indice",
  "resumen",
  "ficha_catalogo",
] as const;
export type FormatoFuente = (typeof FORMATOS_FUENTE)[number];

export const TIPOS_AFIRMACION = [
  "nacimiento",
  "bautismo",
  "matrimonio",
  "defuncion",
  "sepultura",
  "residencia",
  "ocupacion",
  "migracion",
  "padre_de",
  "madre_de",
  "conyuge_de",
  "otro",
] as const;
export type TipoAfirmacion = (typeof TIPOS_AFIRMACION)[number];

/** Afirmaciones que relacionan a dos personas (sujeto → objeto). */
export const TIPOS_RELACION: readonly TipoAfirmacion[] = ["padre_de", "madre_de", "conyuge_de"];
/** Afirmaciones que son un evento de una sola persona. */
export const TIPOS_EVENTO: readonly TipoAfirmacion[] = [
  "nacimiento",
  "bautismo",
  "matrimonio",
  "defuncion",
  "sepultura",
  "residencia",
  "ocupacion",
  "migracion",
];

export interface Persona {
  id: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno?: string;
  /** Otras grafías encontradas en documentos (Lossio / Losio / Lozio). */
  variantes: string[];
  sexo?: "M" | "F";
  /** true = viva, false = fallecida, null = no se sabe (se trata como viva). */
  viva: boolean | null;
  notas?: string;
}

export interface Fuente {
  id: string;
  titulo: string;
  categoria: CategoriaFuente;
  formato: FormatoFuente;
  institucion?: string;
  archivo?: string;
  pais?: string;
  localidad?: string;
  /** Fecha del documento, en formato GEDCOM ("12 MAR 1923", "ABT 1920"). */
  fechaDocumento?: string;
  /** Fecha ISO en que se consultó. */
  fechaConsulta: string;
  signatura?: string;
  url?: string;
  observaciones?: string;
  /** Fuente que no debe aparecer en el dossier (por ejemplo, un trámite legal en curso). */
  reservada?: boolean;
}

export interface Cita {
  fuenteId: string;
  /** Transcripción literal del fragmento que respalda la afirmación. */
  transcripcion?: string;
  traduccion?: string;
  /** Folio, página, acta o entrada dentro de la fuente. */
  ubicacion?: string;
}

export interface Afirmacion {
  id: string;
  tipo: TipoAfirmacion;
  sujetoId: string;
  /** Solo en relaciones: la otra persona. "A padre_de B" → sujeto A, objeto B. */
  objetoId?: string;
  /** Fecha en formato GEDCOM ("25 JAN 1928", "ABT 1928", "BET 1927 AND 1928"). */
  fecha?: string;
  lugar?: string;
  valor?: string;
  nivel: NivelEvidencia;
  razonamiento: string;
  citas: Cita[];
  origen: "usuario" | "agente";
}

export interface Hipotesis {
  id: string;
  descripcion: string;
  personasIds: string[];
  evidenciaParaConfirmar: string;
  evidenciaParaDescartar: string;
  estado: "abierta" | "confirmada" | "descartada";
}

export interface Contradiccion {
  id: string;
  afirmacionesIds: string[];
  descripcion: string;
  explicacionPosible?: string;
}

export interface Pendiente {
  id: string;
  tipo: "busqueda_manual" | "consulta_archivo" | "entrevista" | "busqueda_agente";
  descripcion: string;
  /** Dónde buscar o a quién preguntar, con el detalle que haga falta. */
  detalle?: string;
  prioridad: "alta" | "media" | "baja";
}

export interface DatosExpediente {
  version: 1;
  titulo: string;
  /** Persona desde la que se construye el árbol hacia atrás. */
  raizId?: string;
  personas: Persona[];
  fuentes: Fuente[];
  afirmaciones: Afirmacion[];
  hipotesis: Hipotesis[];
  contradicciones: Contradiccion[];
  pendientes: Pendiente[];
  /** Límites de la investigación: qué no se pudo consultar y por qué. */
  limites: string[];
}
