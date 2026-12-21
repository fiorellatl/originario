import { describe, expect, it } from "vitest";
import { construirArbol } from "../src/dominio/arbol.js";
import { auditar } from "../src/dominio/auditor.js";
import { ErrorExpediente, Expediente } from "../src/dominio/expediente.js";
import { rangoDeAnios } from "../src/dominio/fechas.js";
import { exportarGedcom } from "../src/export/gedcom.js";

/** Familia ficticia para pruebas. */
function expedienteBase() {
  const e = new Expediente({ titulo: "Familia de prueba" });
  const hija = e.agregarPersona({ nombres: "Lucía", apellidoPaterno: "Prado", apellidoMaterno: "Ruiz", viva: true, sexo: "F" });
  const padre = e.agregarPersona({ nombres: "Jorge", apellidoPaterno: "Prado", apellidoMaterno: "Salas", viva: false, sexo: "M" });
  const abuelo = e.agregarPersona({ nombres: "Tomás", apellidoPaterno: "Prado", viva: false, sexo: "M" });
  e.datos.raizId = hija.id;
  const acta = e.agregarFuente({
    titulo: "Acta de nacimiento de Jorge Prado Salas",
    categoria: "registro_civil",
    formato: "imagen_de_original",
    institucion: "Municipalidad de Trujillo",
    pais: "Perú",
    localidad: "Trujillo",
    fechaDocumento: "3 MAR 1950",
    fechaConsulta: "2026-12-21",
    signatura: "Libro 12, folio 40",
  });
  const indice = e.agregarFuente({
    titulo: "Índice de nacimientos de Trujillo",
    categoria: "registro_civil",
    formato: "indice",
    fechaConsulta: "2026-12-21",
  });
  const arbol = e.agregarFuente({
    titulo: "Perfil en un árbol público",
    categoria: "arbol_publico",
    formato: "resumen",
    fechaConsulta: "2026-12-21",
    url: "https://example.org/perfil",
  });
  return { e, hija, padre, abuelo, acta, indice, arbol };
}

describe("reglas de evidencia", () => {
  it("rechaza CONFIRMADO sin documento original", () => {
    const { e, padre, indice } = expedienteBase();
    expect(() =>
      e.agregarAfirmacion({
        tipo: "nacimiento", sujetoId: padre.id, fecha: "3 MAR 1950", nivel: "CONFIRMADO",
        razonamiento: "índice", citas: [{ fuenteId: indice.id }], origen: "agente",
      }),
    ).toThrow(/máximo con estas citas es POSIBLE/);
  });

  it("acepta CONFIRMADO con imagen del original y transcripción literal", () => {
    const { e, padre, acta } = expedienteBase();
    const a = e.agregarAfirmacion({
      tipo: "nacimiento", sujetoId: padre.id, fecha: "3 MAR 1950", lugar: "Trujillo, La Libertad, Perú",
      nivel: "CONFIRMADO", razonamiento: "acta",
      citas: [{ fuenteId: acta.id, transcripcion: "nació el tres de marzo de mil novecientos cincuenta", ubicacion: "folio 40" }],
      origen: "agente",
    });
    expect(a.nivel).toBe("CONFIRMADO");
  });

  it("un árbol público nunca sube de POSIBLE", () => {
    const { e, padre, abuelo, arbol } = expedienteBase();
    expect(() =>
      e.agregarAfirmacion({
        tipo: "padre_de", sujetoId: abuelo.id, objetoId: padre.id, nivel: "MUY_PROBABLE",
        razonamiento: "árbol", citas: [{ fuenteId: arbol.id, transcripcion: "x" }], origen: "agente",
      }),
    ).toThrow(ErrorExpediente);
  });

  it("no crea un homónimo sin decir que es otra persona", () => {
    const { e } = expedienteBase();
    expect(() => e.agregarPersona({ nombres: "Jorge", apellidoPaterno: "Prado", viva: null })).toThrow(/ya existe/);
    const otro = e.agregarPersona(
      { nombres: "Jorge", apellidoPaterno: "Prado", apellidoMaterno: "Vega", viva: null, notas: "otra madre" },
      { esPersonaDistinta: true },
    );
    expect(otro.id).toBeDefined();
  });
});

describe("árbol calculado", () => {
  it("solo incluye relaciones respaldadas", () => {
    const { e, hija, padre, abuelo, acta, arbol } = expedienteBase();
    e.agregarAfirmacion({
      tipo: "padre_de", sujetoId: padre.id, objetoId: hija.id, nivel: "CONFIRMADO", razonamiento: "acta",
      citas: [{ fuenteId: acta.id, transcripcion: "hija de Jorge Prado Salas" }], origen: "agente",
    });
    e.agregarAfirmacion({
      tipo: "padre_de", sujetoId: abuelo.id, objetoId: padre.id, nivel: "POSIBLE", razonamiento: "árbol público",
      citas: [{ fuenteId: arbol.id }], origen: "agente",
    });
    const a = construirArbol(e.datos);
    expect(a.nodos.map((n) => n.personaId)).toEqual([hija.id, padre.id]);
    expect(a.relacionesPendientes).toHaveLength(1);
    expect(a.nodos[0]!.privada).toBe(true);
  });
});

describe("auditor", () => {
  it("detecta fechas de nacimiento incompatibles y cronología imposible", () => {
    const { e, padre, hija, acta, indice } = expedienteBase();
    e.agregarAfirmacion({
      tipo: "nacimiento", sujetoId: padre.id, fecha: "1950", nivel: "POSIBLE", razonamiento: "",
      citas: [{ fuenteId: acta.id }], origen: "agente",
    });
    e.agregarAfirmacion({
      tipo: "nacimiento", sujetoId: padre.id, fecha: "1958", nivel: "POSIBLE", razonamiento: "",
      citas: [{ fuenteId: indice.id }], origen: "agente",
    });
    e.agregarAfirmacion({
      tipo: "nacimiento", sujetoId: hija.id, fecha: "1949", nivel: "NO_VERIFICADO", razonamiento: "", citas: [], origen: "usuario",
    });
    e.agregarAfirmacion({
      tipo: "padre_de", sujetoId: padre.id, objetoId: hija.id, nivel: "NO_VERIFICADO", razonamiento: "", citas: [], origen: "usuario",
    });
    const tipos = auditar(e.datos).map((a) => a.tipo);
    expect(tipos).toContain("contradiccion_fechas");
    expect(tipos).toContain("cronologia_imposible");
  });
});

describe("fechas GEDCOM", () => {
  it("interpreta rangos", () => {
    expect(rangoDeAnios("BET 1927 AND 1928")).toEqual({ desde: 1927, hasta: 1928 });
    expect(rangoDeAnios("25 JAN 1928")).toEqual({ desde: 1928, hasta: 1928 });
    expect(rangoDeAnios("ABT 1900")).toEqual({ desde: 1898, hasta: 1902 });
  });
});

describe("GEDCOM", () => {
  it("oculta a los vivos y cita fuentes", () => {
    const { e, hija, padre, acta } = expedienteBase();
    e.agregarAfirmacion({
      tipo: "nacimiento", sujetoId: padre.id, fecha: "3 MAR 1950", nivel: "CONFIRMADO", razonamiento: "acta",
      citas: [{ fuenteId: acta.id, transcripcion: "nació el tres de marzo", ubicacion: "folio 40" }], origen: "agente",
    });
    e.agregarAfirmacion({
      tipo: "padre_de", sujetoId: padre.id, objetoId: hija.id, nivel: "CONFIRMADO", razonamiento: "acta",
      citas: [{ fuenteId: acta.id, transcripcion: "hija de Jorge" }], origen: "agente",
    });
    const ged = exportarGedcom(e.datos, { fecha: new Date(Date.UTC(2026, 11, 21)) });
    expect(ged).toContain("0 HEAD");
    expect(ged).toContain("1 NAME Privado /Privado/");
    expect(ged).not.toContain("Lucía");
    expect(ged).toContain("1 NAME Jorge /Prado Salas/");
    expect(ged).toContain("3 QUAY 3");
    expect(ged).toMatch(/1 HUSB @I2@\n1 CHIL @I1@/);
    expect(ged.trimEnd().endsWith("0 TRLR")).toBe(true);
  });
});
