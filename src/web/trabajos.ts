import { randomUUID } from "node:crypto";
import { documentoDesdeBytes } from "../agente/documentos.js";
import { investigar } from "../agente/investigador.js";
import { Expediente } from "../dominio/expediente.js";
import { clienteDeInvestigacion } from "./familysearch-web.js";
import {
  enNetlify,
  guardarExpediente,
  guardarRegistro,
  leerArchivoDocumento,
  leerExpediente,
  leerRegistro,
  sigueActiva,
  type Registro,
} from "./almacen.js";

/**
 * Corre la investigación en segundo plano y va dejando avances legibles
 * para la página de seguimiento. En tu PC corre dentro del servidor; en
 * Netlify, en una función de fondo (hasta 15 minutos).
 */

export const CONFIG = {
  modelo: process.env.ORIGINARIO_MODELO ?? "claude-opus-5-5",
  presupuestoUSD: Number(process.env.ORIGINARIO_PRESUPUESTO_USD ?? "1.5"),
  presupuestoDocumentosUSD: Number(process.env.ORIGINARIO_PRESUPUESTO_DOCUMENTOS_USD ?? "0.6"),
  maxActivas: Number(process.env.ORIGINARIO_MAX_ACTIVAS ?? "2"),
};

/** Lo que hay que investigar en un turno. Viaja a la función de fondo, así que solo lleva nombres. */
export interface Pedido {
  tipo: "inicial" | "documentos";
  nota?: string;
  documentos?: string[];
}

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

async function correr(id: string, pedido: Pedido) {
  let registro = (await leerRegistro(id))!;
  const expediente = Expediente.desdeJSON(await leerExpediente(id));
  const documentos = await Promise.all((pedido.documentos ?? []).map(async (a) => documentoDesdeBytes(a.replace(/^\d+-/, ""), await leerArchivoDocumento(id, a))));
  // La familia puede responder sobre el árbol mientras se investiga: esas
  // respuestas se guardan aparte y no deben pisarse con la copia de este turno.
  const guardar = async () => {
    const actual = await leerRegistro(id).catch(() => undefined);
    if (actual?.respuestas) registro.respuestas = actual.respuestas;
    await guardarRegistro(registro);
  };
  const anotar = async (texto: string) => {
    registro.avances.push({ t: new Date().toISOString(), texto });
    if (registro.avances.length > 200) registro.avances.splice(0, registro.avances.length - 200);
    await guardar();
  };
  const costoPrevio = registro.costoUSD;
  try {
    await anotar(
      documentos.length
        ? `Leyendo ${documentos.length === 1 ? "el documento" : `${documentos.length} documentos`} que subiste.`
        : pedido.nota?.startsWith("Respuestas de la familia") ? "Revisando tus respuestas sobre el árbol." : "Empecé a investigar.",
    );
    const r = await investigar(expediente, {
      modelo: CONFIG.modelo,
      presupuestoUSD: pedido.tipo === "documentos" ? CONFIG.presupuestoDocumentosUSD : CONFIG.presupuestoUSD,
      esfuerzo: "high",
      documentos: documentos.length ? documentos : undefined,
      notaFamilia: pedido.nota,
      familySearch: await clienteDeInvestigacion(id),
      alAvanzar: async (ev) => {
        if (ev.tipo === "respuesta") {
          registro.costoUSD = costoPrevio + ev.totalUSD;
          await guardarExpediente(id, expediente.aJSON());
          await guardar();
        } else if (ev.tipo === "herramienta") {
          const t = avanceLegible(ev.nombre, ev.resultado, ev.error);
          if (t) await anotar(t);
        }
      },
    });
    await guardarExpediente(id, expediente.aJSON());
    registro = { ...registro, estado: "listo", resumen: r.resumenFinal, turno: undefined };
    await anotar(r.motivoFin === "presupuesto" ? "Llegué al límite de esta búsqueda. Lo encontrado ya está guardado." : "Terminé esta búsqueda.");
  } catch (err) {
    registro = { ...registro, estado: "error", error: err instanceof Error ? err.message : String(err), turno: undefined };
    await anotar("La investigación se detuvo por un error. Lo encontrado hasta aquí está guardado.");
  }
}

/**
 * Marca la investigación como en curso y la lanza sin esperarla.
 * `origen` es la dirección del sitio (para llamar a la función de fondo en Netlify).
 */
export async function lanzar(registro: Registro, pedido: Pedido, origen: string): Promise<void> {
  if (sigueActiva(registro) && registro.turno) {
    throw new Error("La investigación todavía está en curso. Espera a que termine.");
  }
  const turno = randomUUID();
  Object.assign(registro, { estado: "investigando", turno, error: undefined });
  await guardarRegistro(registro);
  if (!enNetlify()) {
    void correr(registro.id, pedido);
    return;
  }
  const r = await fetch(`${origen}/.netlify/functions/investigar-fondo`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: registro.id, turno, pedido }),
  });
  if (r.status !== 202 && !r.ok) {
    Object.assign(registro, { estado: "error", turno: undefined, error: `No se pudo iniciar (${r.status})` });
    await guardarRegistro(registro);
    throw new Error("No pudimos iniciar la investigación. Inténtalo de nuevo en un momento.");
  }
}

/** Lo llama la función de fondo: corre el turno solo si es el vigente. */
export async function correrTurno(id: string, turno: string, pedido: Pedido): Promise<boolean> {
  const registro = await leerRegistro(id);
  if (!registro || registro.turno !== turno || registro.estado !== "investigando") return false;
  await correr(id, pedido);
  return true;
}
