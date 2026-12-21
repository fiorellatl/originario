// Genera un expediente ficticio con distintos niveles de evidencia, para ver el dossier.
// Uso: npx tsx ejemplos/expediente-ejemplo.mts > ejemplos/familia-ejemplo.expediente.json
import { Expediente } from "../src/dominio/expediente.js";

const e = new Expediente({ titulo: "Familia Prado Ruiz (ejemplo ficticio)" });
const hoy = "2026-12-21";
const P = (nombres: string, ap: string, am: string | undefined, sexo: "M" | "F", viva: boolean | null) =>
  e.agregarPersona({ nombres, apellidoPaterno: ap, apellidoMaterno: am, sexo, viva });

const lucia = P("Lucía", "Prado", "Ruiz", "F", true);
const jorge = P("Jorge", "Prado", "Salas", "M", false);
const elena = P("Elena", "Ruiz", "Paredes", "F", true);
const tomas = P("Tomás", "Prado", "Vega", "M", false);
const rosa = P("Rosa", "Salas", "Ibáñez", "F", false);
const manuel = P("Manuel", "Ruiz", undefined, "M", false);
const carmen = P("Carmen", "Paredes", "Luna", "F", false);
const anselmo = P("Anselmo", "Prado", undefined, "M", false);
const tio = P("Raúl", "Prado", "Salas", "M", false);
const josefa = P("Josefa", "Vega", "Arana", "F", false);
const ignacio = P("Ignacio", "Salas", "Mendoza", "M", false);
const dolores = P("Dolores", "Ibáñez", undefined, "F", false);
const benito = P("Benito", "Paredes", undefined, "M", false);
const eusebio = P("Eusebio", "Prado", undefined, "M", false);
e.datos.raizId = lucia.id;

const testimonio = e.agregarFuente({ titulo: "Testimonio de Lucía Prado Ruiz", categoria: "testimonio", formato: "resumen", fechaConsulta: hoy });
const actaJorge = e.agregarFuente({
  titulo: "Partida de nacimiento de Jorge Prado Salas", categoria: "registro_civil", formato: "imagen_de_original",
  institucion: "Municipalidad Provincial de Trujillo", pais: "Perú", localidad: "Trujillo", fechaDocumento: "10 MAR 1950",
  fechaConsulta: hoy, signatura: "Libro 12, folio 40, acta 233",
});
const bautismo = e.agregarFuente({
  titulo: "Libro de bautismos de la parroquia de San Pedro", categoria: "parroquial", formato: "imagen_de_original",
  institucion: "Arzobispado de Cajamarca", pais: "Perú", localidad: "Cajamarca", fechaDocumento: "1921",
  fechaConsulta: hoy, signatura: "Libro 34, f. 112v", url: "https://www.familysearch.org/ark:/ejemplo",
});
const indice = e.agregarFuente({ titulo: "Índice de matrimonios de La Libertad", categoria: "registro_civil", formato: "indice", fechaConsulta: hoy, url: "https://example.org/indice" });
const censo = e.agregarFuente({ titulo: "Padrón electoral de 1956", categoria: "censo", formato: "transcripcion", fechaConsulta: hoy, institucion: "Jurado Nacional de Elecciones" });
const arbolPub = e.agregarFuente({ titulo: "Árbol público en Geneanet", categoria: "arbol_publico", formato: "resumen", fechaConsulta: hoy, url: "https://gw.geneanet.org/ejemplo" });
const notarial = e.agregarFuente({ titulo: "Aviso notarial de sucesión", categoria: "periodico", formato: "resumen", fechaConsulta: hoy, reservada: true });

const A = (x: Parameters<typeof e.agregarAfirmacion>[0]) => e.agregarAfirmacion(x);
const dicho = (s: string, o: string, t: "padre_de" | "madre_de") =>
  A({ tipo: t, sujetoId: s, objetoId: o, nivel: "NO_VERIFICADO", razonamiento: "Lo cuenta la familia.", citas: [{ fuenteId: testimonio.id }], origen: "usuario" });

A({ tipo: "padre_de", sujetoId: jorge.id, objetoId: lucia.id, nivel: "NO_VERIFICADO", razonamiento: "Testimonio de la propia Lucía.", citas: [{ fuenteId: testimonio.id }], origen: "usuario" });
dicho(elena.id, lucia.id, "madre_de");
A({ tipo: "nacimiento", sujetoId: jorge.id, fecha: "3 MAR 1950", lugar: "Trujillo, La Libertad, Perú", nivel: "CONFIRMADO",
  razonamiento: "Partida de nacimiento original, leída y transcrita.", citas: [{ fuenteId: actaJorge.id, transcripcion: "…nació el tres de marzo de mil novecientos cincuenta…", ubicacion: "acta 233" }], origen: "agente" });
A({ tipo: "padre_de", sujetoId: tomas.id, objetoId: jorge.id, nivel: "CONFIRMADO", razonamiento: "La partida nombra al padre.", citas: [{ fuenteId: actaJorge.id, transcripcion: "…hijo legítimo de don Tomás Prado Vega…" }], origen: "agente" });
A({ tipo: "madre_de", sujetoId: rosa.id, objetoId: jorge.id, nivel: "CONFIRMADO", razonamiento: "La partida nombra a la madre.", citas: [{ fuenteId: actaJorge.id, transcripcion: "…y de doña Rosa Salas Ibáñez…" }], origen: "agente" });
A({ tipo: "defuncion", sujetoId: jorge.id, fecha: "2019", lugar: "Lima, Perú", nivel: "NO_VERIFICADO", razonamiento: "Testimonio.", citas: [{ fuenteId: testimonio.id }], origen: "usuario" });
A({ tipo: "bautismo", sujetoId: tomas.id, fecha: "BET 1920 AND 1921", lugar: "Cajamarca, Perú", nivel: "POSIBLE", razonamiento: "Un Tomás Prado bautizado en San Pedro; la edad encaja, pero no hay más datos que lo identifiquen.", citas: [{ fuenteId: bautismo.id, ubicacion: "f. 112v" }], origen: "agente" });
A({ tipo: "padre_de", sujetoId: anselmo.id, objetoId: tomas.id, nivel: "POSIBLE", razonamiento: "El bautismo posible nombra a un Anselmo Prado como padre.", citas: [{ fuenteId: bautismo.id }], origen: "agente" });
A({ tipo: "conyuge_de", sujetoId: tomas.id, objetoId: rosa.id, fecha: "ABT 1947", lugar: "Trujillo, Perú", nivel: "MUY_PROBABLE", razonamiento: "Índice de matrimonios y padrón coinciden en nombres y lugar.", citas: [{ fuenteId: indice.id }, { fuenteId: censo.id }], origen: "agente" });
A({ tipo: "ocupacion", sujetoId: tomas.id, valor: "Maestro de escuela", fecha: "1956", nivel: "POSIBLE", razonamiento: "Padrón electoral.", citas: [{ fuenteId: censo.id }], origen: "agente" });
A({ tipo: "nacimiento", sujetoId: rosa.id, fecha: "ABT 1925", lugar: "Huamachuco, La Libertad, Perú", nivel: "NO_VERIFICADO", razonamiento: "Testimonio y árbol público.", citas: [{ fuenteId: testimonio.id }, { fuenteId: arbolPub.id }], origen: "agente" });
const n1 = A({ tipo: "nacimiento", sujetoId: manuel.id, fecha: "1930", lugar: "Arequipa, Perú", nivel: "CONTRADICHO", razonamiento: "El árbol público dice 1930.", citas: [{ fuenteId: arbolPub.id }], origen: "agente" });
const n2 = A({ tipo: "nacimiento", sujetoId: manuel.id, fecha: "1934", lugar: "Arequipa, Perú", nivel: "NO_VERIFICADO", razonamiento: "La familia recuerda 1934.", citas: [{ fuenteId: testimonio.id }], origen: "usuario" });
dicho(manuel.id, elena.id, "padre_de");
dicho(carmen.id, elena.id, "madre_de");
dicho(tomas.id, tio.id, "padre_de");
A({ tipo: "madre_de", sujetoId: josefa.id, objetoId: tomas.id, nivel: "POSIBLE", razonamiento: "El bautismo posible nombra a Josefa Vega como madre.", citas: [{ fuenteId: bautismo.id }], origen: "agente" });
A({ tipo: "padre_de", sujetoId: ignacio.id, objetoId: rosa.id, nivel: "MUY_PROBABLE", razonamiento: "Índice y padrón coinciden.", citas: [{ fuenteId: indice.id }, { fuenteId: censo.id }], origen: "agente" });
dicho(dolores.id, rosa.id, "madre_de");
dicho(benito.id, carmen.id, "padre_de");
A({ tipo: "padre_de", sujetoId: eusebio.id, objetoId: anselmo.id, nivel: "POSIBLE", razonamiento: "Árbol público y bautismo.", citas: [{ fuenteId: bautismo.id }, { fuenteId: arbolPub.id }], origen: "agente" });
A({ tipo: "nacimiento", sujetoId: eusebio.id, fecha: "ABT 1862", lugar: "Génova, Liguria, Italia", nivel: "POSIBLE", razonamiento: "El árbol público lo da como genovés y el padrón lo llama 'natural de Italia'.", citas: [{ fuenteId: arbolPub.id }, { fuenteId: censo.id }], origen: "agente" });
A({ tipo: "migracion", sujetoId: eusebio.id, fecha: "ABT 1885", lugar: "Callao, Perú", valor: "desde Génova", nivel: "NO_VERIFICADO", razonamiento: "Lo cuenta la familia.", citas: [{ fuenteId: testimonio.id }], origen: "usuario" });
A({ tipo: "nacimiento", sujetoId: anselmo.id, fecha: "ABT 1890", lugar: "Cajamarca, Perú", nivel: "POSIBLE", razonamiento: "Bautismo de su hijo lo da como vecino de Cajamarca.", citas: [{ fuenteId: bautismo.id }], origen: "agente" });
A({ tipo: "nacimiento", sujetoId: ignacio.id, fecha: "ABT 1895", lugar: "Huamachuco, Perú", nivel: "POSIBLE", razonamiento: "Padrón.", citas: [{ fuenteId: censo.id }], origen: "agente" });
A({ tipo: "residencia", sujetoId: tomas.id, lugar: "Jr. Ejemplo 123, Trujillo", fecha: "2020", nivel: "POSIBLE", razonamiento: "Aviso notarial.", citas: [{ fuenteId: notarial.id }], origen: "agente" });

e.agregarContradiccion({ afirmacionesIds: [n1.id, n2.id], descripcion: "El año de nacimiento de Manuel Ruiz difiere: 1930 según un árbol público, 1934 según la familia.", explicacionPosible: "Confusión con un hermano mayor." });
e.agregarHipotesis({ descripcion: "Anselmo Prado, padre del Tomás bautizado en 1921, sería el bisabuelo de Lucía.", personasIds: [anselmo.id, tomas.id], evidenciaParaConfirmar: "Partida de matrimonio de Tomás con los nombres de sus padres.", evidenciaParaDescartar: "Otro Tomás Prado de la misma edad en Cajamarca." });
e.agregarPendiente({ tipo: "consulta_archivo", descripcion: "Pedir la partida de matrimonio de Tomás y Rosa", detalle: "Municipalidad de Trujillo, c. 1947.", prioridad: "alta" });
e.agregarPendiente({ tipo: "entrevista", descripcion: "Preguntar a Elena por los padres de Manuel Ruiz", prioridad: "media" });
e.agregarPendiente({ tipo: "busqueda_agente", descripcion: "Buscar más en FamilySearch", prioridad: "baja" });
e.agregarLimite("No se consultaron los archivos parroquiales de Arequipa, que no están digitalizados.");
console.log(e.aJSON());
