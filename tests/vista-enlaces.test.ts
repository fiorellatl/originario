import { describe, expect, it } from "vitest";
import { enlacesParaPaso } from "../src/web/enlaces.js";
import { limpiarTexto } from "../src/web/vista.js";
import type { DatosExpediente } from "../src/dominio/tipos.js";

describe("limpiarTexto", () => {
  it("quita identificadores internos y traduce niveles", () => {
    expect(limpiarTexto("La hipótesis hip_1f27a9d1 sigue NO_VERIFICADO (con_4f35d373).")).toBe("La hipótesis sigue por verificar.");
  });
});

describe("enlacesParaPaso", () => {
  const datos = {
    personas: [{ id: "per_1", nombres: "Giovanni", apellidoPaterno: "Carbone", variantes: [], viva: false }],
  } as unknown as DatosExpediente;

  it("arma la búsqueda en Italia para la persona mencionada", () => {
    const e = enlacesParaPaso("Buscar el bautizo de Giovanni Carbone en Génova, c. 1860", datos);
    expect(e[0]!.url).toContain("q.surname=Carbone");
    expect(e[0]!.url).toContain("q.anyPlace=Italia");
    expect(e[0]!.url).toContain("q.birthLikeDate.from=1855");
    expect(e.some((x) => x.url.includes("antenati.cultura.gov.it"))).toBe(true);
  });

  it("no inventa enlaces si no reconoce a nadie ni ningún lugar", () => {
    expect(enlacesParaPaso("Preguntar a la tía por fotos", datos)).toEqual([]);
  });
});
