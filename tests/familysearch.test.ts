import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canjearCodigo, ClienteFamilySearch, crearPkce, urlInicioSesion } from "../src/agente/familysearch.js";
import { definicionesHerramientas, ejecutarHerramienta } from "../src/agente/herramientas.js";
import { Expediente } from "../src/dominio/expediente.js";

const config = { appKey: "APPKEY", redirectUri: "http://127.0.0.1:5000/familysearch", entorno: "beta" as const };

function respuesta(cuerpo: unknown, estado = 200) {
  return new Response(estado === 204 ? null : JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } });
}

describe("FamilySearch: inicio de sesión", () => {
  it("arma la URL con PKCE S256", () => {
    const { url, state, codeVerifier } = urlInicioSesion(config);
    const u = new URL(url);
    expect(u.origin).toBe("https://identbeta.familysearch.org");
    expect(u.searchParams.get("client_id")).toBe("APPKEY");
    expect(u.searchParams.get("response_type")).toBe("code");
    expect(u.searchParams.get("state")).toBe(state);
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    const esperado = createHash("sha256").update(codeVerifier).digest("base64url");
    expect(u.searchParams.get("code_challenge")).toBe(esperado);
    expect(codeVerifier.length).toBeGreaterThanOrEqual(43);
  });

  it("canjea el código por un token", async () => {
    let cuerpo = "";
    const fetchFalso = (async (_url: string, init: RequestInit) => {
      cuerpo = String(init.body);
      return respuesta({ access_token: "TOKEN", token_type: "Bearer" });
    }) as unknown as typeof fetch;
    const { codeVerifier } = crearPkce();
    expect(await canjearCodigo(config, "CODE", codeVerifier, fetchFalso)).toBe("TOKEN");
    expect(cuerpo).toContain("grant_type=authorization_code");
    expect(cuerpo).toContain("code_verifier=");
  });
});

describe("FamilySearch: consultas", () => {
  it("busca en el árbol y resume los resultados", async () => {
    let pedida = "";
    const fetchFalso = (async (url: string) => {
      pedida = url;
      return respuesta({
        entries: [
          {
            id: "KWCB-123",
            score: 4.2,
            content: { gedcomx: { persons: [{ id: "KWCB-123", display: { name: "Carlos Lossio Tarrillo", birthDate: "25 January 1928", birthPlace: "Chiclayo, Lambayeque, Perú" } }] } },
          },
        ],
      });
    }) as unknown as typeof fetch;
    const fs = new ClienteFamilySearch("T", "beta", fetchFalso);
    const r = await fs.buscarEnArbol({ apellido: "Lossio", nombre: "Carlos", nombreMadre: "Praxedes" });
    expect(pedida).toContain("apibeta.familysearch.org/platform/tree/search");
    expect(pedida).toContain("q.motherGivenName=Praxedes");
    expect(r[0]).toMatchObject({ id: "KWCB-123", nombre: "Carlos Lossio Tarrillo", lugarNacimiento: "Chiclayo, Lambayeque, Perú" });
    expect(r[0]!.url).toContain("/tree/person/details/KWCB-123");
  });

  it("de los registros solo devuelve título, confianza y enlace", async () => {
    const fetchFalso = (async () =>
      respuesta({ entries: [{ title: "Perú, bautismos católicos: Carlos Lossio", confidence: 5, links: { persistent: { href: "https://familysearch.org/ark:/61903/1:1:XXXX" } }, content: { gedcomx: { persons: [{ display: { name: "secreto" } }] } } }] })) as unknown as typeof fetch;
    const fs = new ClienteFamilySearch("T", "beta", fetchFalso);
    const r = await fs.coincidenciasEnRegistros("KWCB-123");
    expect(r).toEqual([{ titulo: "Perú, bautismos católicos: Carlos Lossio", confianza: 5, url: "https://familysearch.org/ark:/61903/1:1:XXXX" }]);
    await expect(fs.coincidenciasEnRegistros("../x")).rejects.toThrow();
  });

  it("explica una sesión vencida", async () => {
    const fs = new ClienteFamilySearch("T", "beta", (async () => respuesta({}, 401)) as unknown as typeof fetch);
    await expect(fs.buscarEnArbol({ apellido: "Lossio" })).rejects.toThrow(/venció/);
  });
});

describe("FamilySearch: herramientas del agente", () => {
  it("solo aparecen con sesión", async () => {
    const nombres = (ctx = {}) => definicionesHerramientas(ctx).map((h) => h.name);
    expect(nombres()).not.toContain("buscar_familysearch_arbol");
    const fs = new ClienteFamilySearch("T", "beta", (async () => respuesta({}, 204)) as unknown as typeof fetch);
    expect(nombres({ familySearch: fs })).toContain("ver_registros_familysearch");
    const e = new Expediente({ titulo: "x" });
    expect((await ejecutarHerramienta(e, "buscar_familysearch_arbol", { apellido: "Lossio" })).error).toBe(true);
    const r = await ejecutarHerramienta(e, "buscar_familysearch_arbol", { apellido: "Lossio" }, { familySearch: fs });
    expect(r.error).toBe(false);
    expect(JSON.parse(r.contenido).total).toBe(0);
  });
});
