import { readFileSync } from "node:fs";
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { definicionesHerramientas, ejecutarHerramienta, resumenExpediente } from "../src/agente/herramientas.js";
import { investigar } from "../src/agente/investigador.js";
import { expedienteDesdeDatosIniciales } from "../src/dominio/entrada.js";
import { exportarGedcom } from "../src/export/gedcom.js";

const ejemplo = JSON.parse(readFileSync("ejemplos/familia-ejemplo.json", "utf8"));

describe("datos iniciales", () => {
  it("carga todo como NO_VERIFICADO citando el testimonio", () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    expect(e.datos.personas).toHaveLength(5);
    expect(e.datos.afirmaciones.every((a) => a.nivel === "NO_VERIFICADO" && a.citas.length === 1)).toBe(true);
    expect(e.datos.fuentes[0]!.categoria).toBe("testimonio");
    // Nada respaldado todavía: el GEDCOM no arma familias.
    expect(exportarGedcom(e.datos)).not.toContain("FAM");
  });

  it("el resumen marca a los vivos como privados", () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    expect(resumenExpediente(e)).toMatch(/Lucía Prado Ruiz \[per_\w+\] \(viva, privada\)/);
  });
});

describe("herramientas", () => {
  it("tienen esquemas estrictos", () => {
    for (const h of definicionesHerramientas()) {
      expect(h.input_schema.type).toBe("object");
      expect((h.input_schema as { additionalProperties?: boolean }).additionalProperties).toBe(false);
    }
  });

  it("rechazan entradas inválidas y niveles no respaldados", async () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    const malo = await ejecutarHerramienta(e, "registrar_fuente", { titulo: "x" });
    expect(malo.error).toBe(true);

    const f = await ejecutarHerramienta(e, "registrar_fuente", {
      titulo: "Ficha de catálogo de un libro de bautismos",
      categoria: "parroquial",
      formato: "ficha_catalogo",
    });
    const fuenteId = f.contenido.split(": ")[1]!;
    const jorge = e.datos.personas.find((p) => p.nombres === "Jorge")!;
    const r = await ejecutarHerramienta(e, "registrar_afirmacion", {
      tipo: "bautismo",
      sujeto_id: jorge.id,
      fecha: "1950",
      nivel: "CONFIRMADO",
      razonamiento: "aparece en el catálogo",
      citas: [{ fuente_id: fuenteId, transcripcion: "Jorge Prado" }],
    });
    expect(r.error).toBe(true);
    expect(r.contenido).toMatch(/máximo con estas citas es POSIBLE/);
  });
});

describe("bucle del investigador", () => {
  it("ejecuta herramientas, cuenta el costo y termina", async () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    const respuestas = [
      {
        model: "claude-opus-5-5",
        stop_reason: "tool_use",
        usage: { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, server_tool_use: { web_search_requests: 2 } },
        content: [
          { type: "text", text: "Reviso el expediente." },
          { type: "tool_use", id: "t1", name: "leer_expediente", input: {} },
          { type: "tool_use", id: "t2", name: "registrar_limite", input: { descripcion: "Registros civiles de Trujillo solo en FamilySearch con cuenta." } },
        ],
      },
      {
        model: "claude-opus-5-5",
        stop_reason: "end_turn",
        usage: { input_tokens: 2000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
        content: [{ type: "text", text: "Resumen: nada confirmado todavía." }],
      },
    ];
    const enviados: unknown[] = [];
    const cliente = {
      beta: {
        messages: {
          stream: (params: { messages: unknown[] }) => {
            enviados.push(structuredClone(params.messages));
            const r = respuestas.shift()!;
            return { finalMessage: async () => r };
          },
        },
      },
    } as unknown as Anthropic;

    const r = await investigar(e, { cliente });
    expect(r.motivoFin).toBe("terminado");
    expect(r.resumenFinal).toBe("Resumen: nada confirmado todavía.");
    expect(e.datos.limites).toHaveLength(1);
    // 3000 × 4 + 300 × 20 por millón + 2 búsquedas × 0,01
    expect(r.costo.usd).toBeCloseTo(0.012 + 0.006 + 0.02, 6);
    const segundo = enviados[1] as Array<{ role: string; content: Array<{ type: string; tool_use_id: string }> }>;
    const resultados = segundo.at(-1)!;
    expect(resultados.role).toBe("user");
    expect(resultados.content.map((b) => b.tool_use_id)).toEqual(["t1", "t2"]);
  });

  it("se detiene al llegar al presupuesto", async () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    const cliente = {
      beta: {
        messages: {
          stream: () => ({
            finalMessage: async () => ({
              model: "claude-opus-5-5",
              stop_reason: "tool_use",
              usage: { input_tokens: 1_000_000, output_tokens: 0 },
              content: [{ type: "tool_use", id: "x", name: "leer_expediente", input: {} }],
            }),
          }),
        },
      },
    } as unknown as Anthropic;
    const r = await investigar(e, { cliente, presupuestoUSD: 5 });
    expect(r.motivoFin).toBe("presupuesto");
    expect(r.costo.usd).toBeGreaterThanOrEqual(5);
  });
});

describe("pendientes", () => {
  it("acepta la prioridad con mayúsculas o con la palabra prioridad", async () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    for (const prioridad of ["Alta", "prioridad media", " baja "]) {
      const r = await ejecutarHerramienta(e, "registrar_pendiente", { tipo: "Busqueda manual", descripcion: "x", prioridad });
      expect(r.error).toBe(false);
    }
    expect(e.datos.pendientes.map((p) => [p.tipo, p.prioridad])).toEqual([
      ["busqueda_manual", "alta"],
      ["busqueda_manual", "media"],
      ["busqueda_manual", "baja"],
    ]);
  });

  it("anuncia las opciones de prioridad en el esquema", () => {
    const h = definicionesHerramientas().find((x) => x.name === "registrar_pendiente")!;
    const props = (h.input_schema as { properties: Record<string, { enum?: string[] }> }).properties;
    expect(props.prioridad!.enum).toEqual(["alta", "media", "baja"]);
  });
});

describe("actualizar persona", () => {
  it("completa el nombre de pila sin perder el dato anterior", async () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    const tomas = e.datos.personas.find((p) => p.nombres === "Tomás")!;
    const r = await ejecutarHerramienta(e, "actualizar_persona", {
      persona_id: tomas.id,
      nombres: "Tomás Antonio",
      apellido_materno: "Vela",
      nota: "Testimonio de Lucía.",
    });
    expect(r.error).toBe(false);
    expect(tomas.nombres).toBe("Tomás Antonio");
    expect(tomas.variantes).toContain("Tomás Prado");
    expect(tomas.notas).toContain("Testimonio de Lucía.");
  });
});

describe("nota de la familia", () => {
  it("llega al primer mensaje del agente", async () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    let primero = "";
    const cliente = {
      beta: {
        messages: {
          stream: (params: { messages: Array<{ content: string }> }) => {
            primero ||= params.messages[0]!.content;
            return { finalMessage: async () => ({ model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [] }) };
          },
        },
      },
    } as unknown as Anthropic;
    await investigar(e, { cliente, notaFamilia: "El abuelo se llamaba Tomás Antonio." });
    expect(primero).toContain('"""\nEl abuelo se llamaba Tomás Antonio.\n"""');
  });
});

describe("documentos de la familia", () => {
  it("una copia certificada con transcripción permite confirmar", async () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    const f = await ejecutarHerramienta(e, "registrar_fuente", {
      titulo: "Copia certificada del acta de nacimiento de Jorge Prado Salas",
      categoria: "registro_civil",
      formato: "copia_certificada",
      institucion: "RENIEC",
    });
    const jorge = e.datos.personas.find((p) => p.nombres === "Jorge")!;
    const r = await ejecutarHerramienta(e, "registrar_afirmacion", {
      tipo: "nacimiento", sujeto_id: jorge.id, fecha: "3 MAR 1950", nivel: "CONFIRMADO", razonamiento: "acta",
      citas: [{ fuente_id: f.contenido.split(": ")[1]!, transcripcion: "nació el tres de marzo de 1950" }],
    });
    expect(r.error).toBe(false);
  });

  it("se adjuntan como imagen o PDF en el primer mensaje", async () => {
    const e = expedienteDesdeDatosIniciales(ejemplo);
    let contenido: Array<{ type: string }> = [];
    const cliente = {
      beta: {
        messages: {
          stream: (params: { messages: Array<{ content: Array<{ type: string }> }> }) => {
            if (contenido.length === 0) contenido = params.messages[0]!.content;
            return { finalMessage: async () => ({ model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [] }) };
          },
        },
      },
    } as unknown as Anthropic;
    await investigar(e, {
      cliente,
      documentos: [
        { nombre: "acta.jpg", tipo: "image/jpeg", base64: "AAAA" },
        { nombre: "partida.pdf", tipo: "application/pdf", base64: "AAAA" },
      ],
    });
    expect(contenido.map((b) => b.type)).toEqual(["text", "text", "image", "text", "document", "text"]);
  });

  it("rechaza formatos no admitidos", async () => {
    const { leerDocumento } = await import("../src/agente/documentos.js");
    await expect(leerDocumento("README.md")).rejects.toThrow(/formato no admitido/);
  });
});
