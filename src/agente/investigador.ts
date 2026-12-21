import Anthropic from "@anthropic-ai/sdk";
import type { Expediente } from "../dominio/expediente.js";
import { Contador } from "./costos.js";
import { bloquesDeDocumentos, INSTRUCCIONES_DOCUMENTOS, type Documento } from "./documentos.js";
import type { ClienteFamilySearch } from "./familysearch.js";
import { definicionesHerramientas, ejecutarHerramienta, resumenExpediente } from "./herramientas.js";
import { mensajeInicial, PROMPT_SISTEMA } from "./prompt.js";

/**
 * Bucle del investigador sobre la API de Mensajes de Claude.
 *
 * Se usa un bucle propio (y no un agente gestionado) porque cada herramienta
 * escribe en nuestro expediente con sus reglas de evidencia, y porque el tope
 * de gasto se controla después de cada respuesta.
 */

export interface OpcionesInvestigacion {
  modelo?: string;
  /** Tope de gasto en USD. Al 80 % se le pide al agente que cierre. */
  presupuestoUSD?: number;
  maxIteraciones?: number;
  esfuerzo?: "low" | "medium" | "high" | "xhigh" | "max";
  maxBusquedasWeb?: number;
  /** Información nueva que aporta la familia al empezar o continuar. */
  notaFamilia?: string;
  /** Fotos o PDF de actas que aporta la familia. */
  documentos?: Documento[];
  cliente?: Anthropic;
  /** Sesión de FamilySearch de la familia, si inició sesión. */
  familySearch?: ClienteFamilySearch;
  /** Se llama después de cada respuesta, para guardar el expediente y mostrar avance. */
  alAvanzar?: (evento: EventoAvance) => void | Promise<void>;
}

export type EventoAvance =
  | { tipo: "respuesta"; iteracion: number; costoUSD: number; totalUSD: number }
  | { tipo: "herramienta"; nombre: string; error: boolean; resultado: string }
  | { tipo: "texto"; texto: string };

export interface ResultadoInvestigacion {
  motivoFin: "terminado" | "presupuesto" | "iteraciones" | "rechazo";
  resumenFinal: string;
  costo: Contador;
}

type Bloque = Anthropic.Beta.Messages.BetaContentBlock;

export async function investigar(e: Expediente, opciones: OpcionesInvestigacion = {}): Promise<ResultadoInvestigacion> {
  const cliente = opciones.cliente ?? new Anthropic();
  const modelo = opciones.modelo ?? "claude-opus-5-5";
  const presupuesto = opciones.presupuestoUSD ?? 5;
  const maxIteraciones = opciones.maxIteraciones ?? 80;
  const contador = new Contador();
  const avisar = opciones.alAvanzar ?? (() => {});

  const herramientas: Anthropic.Beta.Messages.BetaToolUnion[] = [
    ...definicionesHerramientas({ familySearch: opciones.familySearch }),
    { type: "web_search_20260318", name: "web_search", max_uses: opciones.maxBusquedasWeb ?? 60 },
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: 60 },
  ];

  const docs = opciones.documentos ?? [];
  const primerMensaje = mensajeInicial(resumenExpediente(e), opciones.notaFamilia);
  const mensajes: Anthropic.Beta.Messages.BetaMessageParam[] = [
    {
      role: "user",
      content:
        docs.length === 0
          ? primerMensaje
          : [{ type: "text", text: primerMensaje }, ...bloquesDeDocumentos(docs), { type: "text", text: INSTRUCCIONES_DOCUMENTOS }],
    },
  ];
  let avisoPresupuesto = false;
  let resumenFinal = "";

  for (let iteracion = 1; iteracion <= maxIteraciones; iteracion++) {
    if (contador.usd >= presupuesto) {
      return { motivoFin: "presupuesto", resumenFinal, costo: contador };
    }

    const respuesta = await cliente.beta.messages
      .stream({
        model: modelo,
        max_tokens: 64000,
        system: PROMPT_SISTEMA,
        tools: herramientas,
        messages: mensajes,
        cache_control: { type: "ephemeral" },
        output_config: { effort: opciones.esfuerzo ?? "high" },
        betas: ["server-side-fallback-2026-07-01", "context-management-2025-06-27"],
        fallbacks: "default",
        context_management: {
          edits: [{ type: "clear_tool_uses_20250919", keep: { type: "tool_uses", value: 8 } }],
        },
      })
      .finalMessage();

    const costo = contador.sumar(respuesta.model, respuesta.usage);
    await avisar({ tipo: "respuesta", iteracion, costoUSD: costo, totalUSD: contador.usd });
    mensajes.push({ role: "assistant", content: respuesta.content });

    const texto = respuesta.content
      .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (texto) {
      resumenFinal = texto;
      await avisar({ tipo: "texto", texto });
    }

    if (respuesta.stop_reason === "refusal") {
      return { motivoFin: "rechazo", resumenFinal, costo: contador };
    }
    if (respuesta.stop_reason === "pause_turn") continue; // la búsqueda web sigue en el servidor
    if (respuesta.stop_reason === "end_turn") {
      return { motivoFin: "terminado", resumenFinal, costo: contador };
    }

    const llamadas = respuesta.content.filter(
      (b: Bloque): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use",
    );
    const cortada = respuesta.stop_reason === "max_tokens";
    const resultados: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = await Promise.all(
      llamadas.map(async (llamada) => {
        // Una respuesta cortada puede traer una entrada incompleta: no se ejecuta.
        const r = cortada
          ? { contenido: "La respuesta se cortó por longitud; vuelve a enviar esta llamada.", error: true }
          : await ejecutarHerramienta(e, llamada.name, llamada.input, { familySearch: opciones.familySearch });
        await avisar({ tipo: "herramienta", nombre: llamada.name, error: r.error, resultado: r.contenido });
        return { type: "tool_result", tool_use_id: llamada.id, content: r.contenido, is_error: r.error };
      }),
    );

    if (resultados.length === 0) {
      // Se cortó sin llamar herramientas: se le pide que siga.
      mensajes.push({ role: "user", content: "Continúa." });
    } else {
      mensajes.push({ role: "user", content: resultados });
    }

    if (!avisoPresupuesto && contador.usd >= presupuesto * 0.8) {
      avisoPresupuesto = true;
      mensajes.push({
        role: "system",
        content:
          "Queda menos del 20 % del presupuesto de esta investigación. No inicies búsquedas nuevas: registra los pendientes más valiosos y los límites, y termina con tu resumen.",
      });
    }
  }

  return { motivoFin: "iteraciones", resumenFinal, costo: contador };
}
