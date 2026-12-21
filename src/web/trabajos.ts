import { leerDocumento, type Documento } from "../agente/documentos.js";
import { investigar } from "../agente/investigador.js";
import { Expediente } from "../dominio/expediente.js";
import { clienteDeInvestigacion } from "./familysearch-web.js";
import { guardarExpediente, guardarRegistro, leerExpediente, leerRegistro, type Registro } from "./almacen.js";

/**
 * Corre la investigación en segundo plano dentro del servidor y va dejando
 * avances legibles para la página de seguimiento.
 */

export const CONFIG = {
  modelo: process.env.ORIGINARIO_MODELO ?? "claude-opus-5-5",
  presupuestoUSD: Number(process.env.ORIGINARIO_PRESUPUESTO_USD ?? "1.5"),
  presupuestoDocumentosUSD: Number(process.env.ORIGINARIO_PRESUPUESTO_DOCUMENTOS_USD ?? "0.6"),
  maxActivas: Number(process.env.ORIGINARIO_MAX_ACTIVAS ?? "2"),
};

const enCurso = new Set<string>();

function avanceLegible(nombre: string, resultado: string, error: boolean): string | undefined {
  if (error) return undefined;
  const tras = (prefijo: string) => resultado.replace(prefijo, "").trim();
  switch (nombre) {
    case "registrar_persona":
      return "Encontré a una persona nueva para el árbol.";
    case "actualizar_persona":
      return `Actualicé los datos de ${tras("Persona actualizada:").replace(/\s*\[.*\]$/, "")}.`;
    case "registrar_fuente":
      return "Registré una fuente nueva.";
    case "registrar_afirmacion": {
      const nivel = resultado.match(/\((\w+)\)\s*$/)?.[1];
      return nivel === "CONFIRMADO" || nivel === "MUY_PROBABLE" ? "Un dato quedó respaldado por documentos." : "Anoté un dato nuevo, todavía por comprobar.";
    }
    case "registrar_contradiccion":
      return "Encontré fuentes que no coinciden: lo dejo anotado.";
    case "registrar_hipotesis":
      return "Tengo una hipótesis que hay que comprobar.";
    case "registrar_pendiente":
      return "Anoté algo que conviene buscar después.";
    case "buscar_wikitree":
      return "Revisé árboles colaborativos (como pista, no como prueba).";
    case "buscar_familysearch_arbol":
      return "Busqué en el árbol de FamilySearch.";
    case "ver_registros_familysearch":
      return "Revisé qué registros relaciona FamilySearch.";
    default:
      return undefined;
  }
}

async function correr(id: string, opciones: { documentos?: Documento[]; nota?: string; presupuestoUSD: number }) {
  enCurso.add(id);
  let registro = (await leerRegistro(id))!;
  const expediente = Expediente.desdeJSON(await leerExpediente(id));
  const anotar = async (texto: string) => {
    registro.avances.push({ t: new Date().toISOString(), texto });
    if (registro.avances.length > 200) registro.avances.splice(0, registro.avances.length - 200);
    await guardarRegistro(registro);
  };
  const costoPrevio = registro.costoUSD;
  try {
    await anotar(opciones.documentos?.length ? `Leyendo ${opciones.documentos.length === 1 ? "el documento" : `${opciones.documentos.length} documentos`} que subiste.` : "Empecé a investigar.");
    const r = await investigar(expediente, {
      modelo: CONFIG.modelo,
      presupuestoUSD: opciones.presupuestoUSD,
      esfuerzo: "high",
      documentos: opciones.documentos,
      notaFamilia: opciones.nota,
      familySearch: await clienteDeInvestigacion(id),
      alAvanzar: async (ev) => {
        if (ev.tipo === "respuesta") {
          registro.costoUSD = costoPrevio + ev.totalUSD;
          await guardarExpediente(id, expediente.aJSON());
          await guardarRegistro(registro);
        } else if (ev.tipo === "herramienta") {
          const t = avanceLegible(ev.nombre, ev.resultado, ev.error);
          if (t) await anotar(t);
        }
      },
    });
    await guardarExpediente(id, expediente.aJSON());
    registro = { ...registro, estado: "listo", resumen: r.resumenFinal };
    await anotar(r.motivoFin === "presupuesto" ? "Llegué al límite de esta búsqueda. Lo encontrado ya está guardado." : "Terminé esta búsqueda.");
  } catch (err) {
    registro = { ...registro, estado: "error", error: err instanceof Error ? err.message : String(err) };
    await anotar("La investigación se detuvo por un error. Lo encontrado hasta aquí está guardado.");
  } finally {
    enCurso.delete(id);
  }
}

/** Lanza la investigación sin esperarla. */
export function lanzarInvestigacion(id: string, nota?: string): void {
  if (enCurso.has(id)) return;
  void correr(id, { nota, presupuestoUSD: CONFIG.presupuestoUSD });
}

/** Continúa con los documentos que subió la familia. */
export async function lanzarConDocumentos(registro: Registro, rutas: string[], nota?: string): Promise<void> {
  if (enCurso.has(registro.id)) throw new Error("La investigación todavía está en curso. Espera a que termine para subir documentos.");
  const documentos = await Promise.all(rutas.map(leerDocumento));
  registro.estado = "investigando";
  await guardarRegistro(registro);
  void correr(registro.id, { documentos, nota, presupuestoUSD: CONFIG.presupuestoDocumentosUSD });
}

export function estaEnCurso(id: string): boolean {
  return enCurso.has(id);
}
