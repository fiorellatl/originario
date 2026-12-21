import { describe, expect, it } from "vitest";
import { expedienteDesdeDatosIniciales } from "../src/dominio/entrada.js";
import { busquedasSugeridas, urlBusquedaFamilySearch } from "../src/web/enlaces.js";
import { datosDesdeFormulario, esquemaFormulario, fechaGedcom } from "../src/web/formulario.js";

const formulario = {
  tu: { nombres: "Lucía", apellidoPaterno: "Prado", apellidoMaterno: "Ruiz" },
  parientes: {
    padre: { nombres: "Jorge", apellidoPaterno: "Prado", apellidoMaterno: "Salas", viva: "no", anioNacimiento: "1950", lugarNacimiento: "Trujillo, Perú" },
    madre: { nombres: "Elena", apellidoPaterno: "Ruiz", viva: "si" },
    abuelo_paterno: { nombres: "Tomás", apellidoPaterno: "Prado", anioNacimiento: "c. 1920", lugarNacimiento: "Cajamarca, Perú" },
    abuela_materna: { nombres: "", apellidoPaterno: "" },
  },
  recuerdos: "",
  consentimientoVivos: true,
  consentimientoMetodo: true,
};

describe("formulario de la web", () => {
  it("exige los dos consentimientos y el nombre", () => {
    expect(esquemaFormulario.safeParse({ ...formulario, consentimientoVivos: false }).success).toBe(false);
    expect(esquemaFormulario.safeParse({ ...formulario, tu: { nombres: "", apellidoPaterno: "x" } }).success).toBe(false);
  });

  it("convierte el formulario en datos iniciales con el árbol armado", () => {
    const datos = datosDesdeFormulario(esquemaFormulario.parse(formulario));
    expect(datos.titulo).toBe("Familia Prado Ruiz");
    const clave = (c: string) => datos.personas.find((p) => p.clave === c);
    expect(clave("tu")).toMatchObject({ viva: true, padre: "padre", madre: "madre" });
    expect(clave("padre")).toMatchObject({ viva: false, padre: "abuelo_paterno", nacimiento: { fecha: "1950", lugar: "Trujillo, Perú" } });
    expect(clave("madre")?.viva).toBe(true);
    expect(clave("abuelo_paterno")).toMatchObject({ viva: null, nacimiento: { fecha: "ABT 1920" } });
    expect(clave("abuela_materna")).toBeUndefined();
    expect(() => expedienteDesdeDatosIniciales(datos)).not.toThrow();
  });

  it("lee años aproximados", () => {
    expect(fechaGedcom("1928")).toBe("1928");
    expect(fechaGedcom("c. 1928")).toBe("ABT 1928");
    expect(fechaGedcom("1927-1928")).toBe("BET 1927 AND 1928");
    expect(fechaGedcom("no sé")).toBeUndefined();
  });
});

describe("búsquedas sugeridas de FamilySearch", () => {
  it("arma enlaces solo para antepasados que no están vivos", () => {
    const e = expedienteDesdeDatosIniciales(datosDesdeFormulario(esquemaFormulario.parse(formulario)));
    const b = busquedasSugeridas(e.datos);
    expect(b.map((x) => x.persona)).toEqual(["Jorge Prado Salas", "Tomás Prado"]);
    const u = new URL(b[0]!.url);
    expect(u.hostname).toBe("www.familysearch.org");
    expect(u.searchParams.get("q.fatherGivenName")).toBe("Tomás");
    expect(u.searchParams.get("q.birthLikeDate.from")).toBe("1948");
  });

  it("codifica los parámetros", () => {
    expect(urlBusquedaFamilySearch({ apellido: "Lossio & Co" })).toContain("q.surname=Lossio+%26+Co");
  });
});
