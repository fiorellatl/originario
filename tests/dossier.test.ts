import { describe, expect, it } from "vitest";
import { Expediente } from "../src/dominio/expediente.js";
import { generarDossier } from "../src/dossier/dossier.js";
import { anioCorto, fechaLegible } from "../src/dossier/fechas-es.js";

function expediente() {
  const e = new Expediente({ titulo: "Familia de prueba" });
  const hija = e.agregarPersona({ nombres: "Lucía", apellidoPaterno: "Prado", apellidoMaterno: "Ruiz", viva: true, sexo: "F" });
  const madre = e.agregarPersona({ nombres: "Elena", apellidoPaterno: "Ruiz", viva: true, sexo: "F" });
  const padre = e.agregarPersona({ nombres: "Jorge", apellidoPaterno: "Prado", apellidoMaterno: "Salas", viva: false, sexo: "M" });
  e.datos.raizId = hija.id;
  const testimonio = e.agregarFuente({ titulo: "Testimonio familiar", categoria: "testimonio", formato: "resumen", fechaConsulta: "2026-12-21" });
  const acta = e.agregarFuente({ titulo: "Partida de nacimiento de Jorge", categoria: "registro_civil", formato: "imagen_de_original", fechaConsulta: "2026-12-21" });
  const aviso = e.agregarFuente({ titulo: "Aviso notarial", categoria: "periodico", formato: "resumen", fechaConsulta: "2026-12-21", reservada: true });
  const otra = e.agregarFuente({ titulo: "Nota que la familia prefiere no publicar", categoria: "periodico", formato: "resumen", fechaConsulta: "2026-12-21" });
  const cita = (fuenteId: string) => [{ fuenteId }];
  e.agregarAfirmacion({ tipo: "padre_de", sujetoId: padre.id, objetoId: hija.id, nivel: "NO_VERIFICADO", razonamiento: "t", citas: cita(testimonio.id), origen: "usuario" });
  e.agregarAfirmacion({ tipo: "madre_de", sujetoId: madre.id, objetoId: hija.id, nivel: "NO_VERIFICADO", razonamiento: "t", citas: cita(testimonio.id), origen: "usuario" });
  e.agregarAfirmacion({ tipo: "nacimiento", sujetoId: hija.id, fecha: "1 JAN 1990", lugar: "Calle Secreta 1, Lima", nivel: "NO_VERIFICADO", razonamiento: "t", citas: cita(testimonio.id), origen: "usuario" });
  e.agregarAfirmacion({ tipo: "nacimiento", sujetoId: padre.id, fecha: "3 MAR 1950", lugar: "Trujillo", nivel: "CONFIRMADO", razonamiento: "acta", citas: [{ fuenteId: acta.id, transcripcion: "nació el tres de marzo" }], origen: "agente" });
  e.agregarAfirmacion({ tipo: "residencia", sujetoId: padre.id, lugar: "Jr. Reservado 341", nivel: "POSIBLE", razonamiento: "aviso", citas: cita(aviso.id), origen: "agente" });
  e.agregarAfirmacion({ tipo: "ocupacion", sujetoId: padre.id, valor: "Dato que no se publica", nivel: "POSIBLE", razonamiento: "nota", citas: cita(otra.id), origen: "agente" });
  return { e, otra };
}

describe("fechas en español", () => {
  it("traduce fechas GEDCOM", () => {
    expect(fechaLegible("25 JAN 1928")).toBe("25 de enero de 1928");
    expect(fechaLegible("ABT 1920")).toBe("hacia 1920");
    expect(fechaLegible("BET 1927 AND 1928")).toBe("entre 1927 y 1928");
    expect(anioCorto("ABT 1920")).toBe("c. 1920");
  });
});

describe("dossier", () => {
  it("muestra a los vivos solo con su nombre, sin fechas ni lugares", () => {
    const html = generarDossier(expediente().e.datos, { fecha: new Date(2026, 11, 21) });
    expect(html).toContain("Lucía Prado Ruiz");
    expect(html).not.toContain("Calle Secreta");
    expect(html).not.toContain("1 de enero de 1990");
    expect(html).toContain("Nació el 3 de marzo de 1950 en Trujillo");
    expect(html).toContain("nivel-confirmado");
  });

  it("puede ocultar también los nombres de los vivos", () => {
    const html = generarDossier(expediente().e.datos, { ocultarVivos: true });
    expect(html).not.toContain("Lucía");
    expect(html).not.toContain("Elena");
    expect(html).toContain("Jorge Prado Salas");
  });

  it("no publica fuentes reservadas ni los datos que solo se apoyan en ellas", () => {
    const { e, otra } = expediente();
    const html = generarDossier(e.datos, { excluirFuentes: [otra.id] });
    expect(html).not.toContain("Aviso notarial");
    expect(html).not.toContain("Jr. Reservado");
    expect(html).not.toContain("Dato que no se publica");
    expect(html).toContain("Partida de nacimiento de Jorge");
  });

  it("escapa el HTML de los textos", () => {
    const { e } = expediente();
    const html = generarDossier(e.datos, { titulo: "<script>x</script>", dedicatoria: "A & B" });
    expect(html).not.toContain("<script>x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("A &amp; B");
  });
});

describe("dossier: diseño", () => {
  it("tiene portada, índice, abanico y página de colofón", () => {
    const html = generarDossier(expediente().e.datos, { dedicatoria: "Para mamá" });
    expect(html).toContain('class="portada"');
    expect(html).toContain('class="dedicatoria"');
    expect(html).toContain('class="abanico"');
    expect(html).toContain("Capítulo I");
    expect(html).toContain("Padre");
  });
});

describe("lugares", () => {
  it("reconoce países y ciudades", async () => {
    const { paisDe, ciudadDe, compararLugares } = await import("../src/dossier/lugares.js");
    expect(paisDe("Génova, Liguria, Italia")).toBe("Italia");
    expect(paisDe("Chiclayo, Lambayeque")).toBe("Perú");
    expect(paisDe("Huancayo")).toBe("Perú");
    expect(paisDe("Springfield")).toBeUndefined();
    expect(ciudadDe("Jr. Pachitea 341, Huancayo, Junín, Perú")).toBe("Huancayo");
    expect(compararLugares("Génova, Italia", "Lima, Perú")).toBe("entre_paises");
    expect(compararLugares("Huancayo, Junín, Perú", "Lima, Perú")).toBe("interno");
    expect(compararLugares("Lima, Perú", "Lima, Lima, Perú")).toBeUndefined();
  });

  it("muestra el capítulo de orígenes y la ascendencia extranjera sin lugares de vivos", () => {
    const e = new Expediente({ titulo: "Prueba" });
    const hija = e.agregarPersona({ nombres: "Ana", apellidoPaterno: "Rossi", viva: true, sexo: "F" });
    const padre = e.agregarPersona({ nombres: "Juan", apellidoPaterno: "Rossi", viva: false, sexo: "M" });
    const abuelo = e.agregarPersona({ nombres: "Giovanni", apellidoPaterno: "Rossi", viva: false, sexo: "M" });
    e.datos.raizId = hija.id;
    const f = e.agregarFuente({ titulo: "Testimonio", categoria: "testimonio", formato: "resumen", fechaConsulta: "2026-12-21" });
    const cita = [{ fuenteId: f.id }];
    const af = (x: Parameters<typeof e.agregarAfirmacion>[0]) => e.agregarAfirmacion(x);
    af({ tipo: "padre_de", sujetoId: padre.id, objetoId: hija.id, nivel: "NO_VERIFICADO", razonamiento: "t", citas: cita, origen: "usuario" });
    af({ tipo: "padre_de", sujetoId: abuelo.id, objetoId: padre.id, nivel: "NO_VERIFICADO", razonamiento: "t", citas: cita, origen: "usuario" });
    af({ tipo: "nacimiento", sujetoId: hija.id, lugar: "Barrio Privado, Cusco, Perú", nivel: "NO_VERIFICADO", razonamiento: "t", citas: cita, origen: "usuario" });
    af({ tipo: "nacimiento", sujetoId: padre.id, lugar: "Lima, Perú", nivel: "NO_VERIFICADO", razonamiento: "t", citas: cita, origen: "usuario" });
    af({ tipo: "nacimiento", sujetoId: abuelo.id, lugar: "Génova, Liguria, Italia", nivel: "NO_VERIFICADO", razonamiento: "t", citas: cita, origen: "usuario" });
    const html = generarDossier(e.datos);
    expect(html).toContain("De dónde venimos");
    expect(html).toContain("Génova, Italia");
    expect(html).toContain("Ascendencia de otros países");
    expect(html).toContain("no basta");
    expect(html).not.toContain("Barrio Privado");
  });
});

describe("dossier: textos excluidos", () => {
  it("omite pendientes y datos que mencionan una palabra", () => {
    const { e } = expediente();
    e.agregarPendiente({ tipo: "consulta_archivo", descripcion: "Pedir la partida registral de la casa de Jr. Reservado", prioridad: "media" });
    e.agregarPendiente({ tipo: "entrevista", descripcion: "Preguntar por los bisabuelos", prioridad: "alta" });
    const html = generarDossier(e.datos, { excluirTextos: ["reservado"] });
    expect(html).not.toMatch(/reservado/i);
    expect(html).toContain("Preguntar por los bisabuelos");
  });
});
