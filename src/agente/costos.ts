import type Anthropic from "@anthropic-ai/sdk";

/**
 * Precios en USD por millón de tokens, de https://platform.claude.com/docs/en/about-claude/pricing
 * (consultado el 2026-12-21). Escritura de caché a 5 minutos = 1,25 × entrada.
 */
const PRECIOS: Record<string, { entrada: number; salida: number; lecturaCache: number }> = {
  "claude-opus-5-5": { entrada: 4, salida: 20, lecturaCache: 0.2 },
  "claude-sonnet-5-5": { entrada: 2, salida: 10, lecturaCache: 0.1 },
  "claude-haiku-5-5": { entrada: 0.1, salida: 0.5, lecturaCache: 0.01 },
};
const USD_POR_BUSQUEDA_WEB = 10 / 1000;

export class Contador {
  usd = 0;
  busquedasWeb = 0;
  tokensEntrada = 0;
  tokensSalida = 0;

  sumar(modelo: string, uso: Anthropic.Beta.Messages.BetaUsage): number {
    const p = PRECIOS[modelo] ?? PRECIOS["claude-opus-5-5"]!;
    const entrada = uso.input_tokens ?? 0;
    const creacion = uso.cache_creation_input_tokens ?? 0;
    const lectura = uso.cache_read_input_tokens ?? 0;
    const salida = uso.output_tokens ?? 0;
    const busquedas = uso.server_tool_use?.web_search_requests ?? 0;
    const costo =
      (entrada * p.entrada + creacion * p.entrada * 1.25 + lectura * p.lecturaCache + salida * p.salida) / 1_000_000 +
      busquedas * USD_POR_BUSQUEDA_WEB;
    this.usd += costo;
    this.busquedasWeb += busquedas;
    this.tokensEntrada += entrada + creacion + lectura;
    this.tokensSalida += salida;
    return costo;
  }

  resumen(): string {
    return `${this.usd.toFixed(2)} USD · ${this.busquedasWeb} búsquedas web · ${this.tokensEntrada.toLocaleString("es")} tokens de entrada · ${this.tokensSalida.toLocaleString("es")} de salida`;
  }
}
