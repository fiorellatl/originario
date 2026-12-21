import { createHash, randomBytes } from "node:crypto";

/**
 * Cliente de la API oficial de FamilySearch.
 *
 * Reglas que respeta (ver developers.familysearch.org):
 * - Cada persona inicia sesión con su propia cuenta (OAuth 2.0 con PKCE). Nunca
 *   pedimos ni guardamos contraseñas.
 * - El Family Tree es un árbol colaborativo: para nosotros es una pista, no una prueba.
 * - El contenido de los registros históricos solo lo muestra FamilySearch. De las
 *   coincidencias con registros usamos el título, la confianza y el enlace, y es la
 *   persona quien abre el registro en FamilySearch y nos trae lo que ve.
 */

export type EntornoFamilySearch = "beta" | "produccion";

const HOSTS: Record<EntornoFamilySearch, { ident: string; api: string; web: string }> = {
  beta: { ident: "https://identbeta.familysearch.org", api: "https://apibeta.familysearch.org", web: "https://beta.familysearch.org" },
  produccion: { ident: "https://ident.familysearch.org", api: "https://api.familysearch.org", web: "https://www.familysearch.org" },
};

const RUTA_AUTORIZACION = "/cis-web/oauth2/v3/authorization";
const RUTA_TOKEN = "/cis-web/oauth2/v3/token";
const ATOM_JSON = "application/x-gedcomx-atom+json";

export interface ConfigFamilySearch {
  /** La "app key" que FamilySearch asigna al registrar la app. */
  appKey: string;
  redirectUri: string;
  entorno: EntornoFamilySearch;
}

/* ---------- Inicio de sesión (OAuth 2.0 + PKCE) ---------- */

export interface InicioSesion {
  url: string;
  state: string;
  codeVerifier: string;
}

const base64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function crearPkce(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = base64url(randomBytes(48)); // 64 caracteres
  const codeChallenge = base64url(createHash("sha256").update(codeVerifier).digest());
  return { codeVerifier, codeChallenge };
}

export function urlInicioSesion(config: ConfigFamilySearch): InicioSesion {
  const { codeVerifier, codeChallenge } = crearPkce();
  const state = base64url(randomBytes(16));
  const params = new URLSearchParams({
    client_id: config.appKey,
    redirect_uri: config.redirectUri,
    response_type: "code",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return { url: `${HOSTS[config.entorno].ident}${RUTA_AUTORIZACION}?${params}`, state, codeVerifier };
}

export class ErrorFamilySearch extends Error {
  constructor(
    mensaje: string,
    readonly estado?: number,
  ) {
    super(mensaje);
  }
}

/** Canjea el código de la redirección por un token de acceso (dura como máximo 24 h). */
export async function canjearCodigo(
  config: ConfigFamilySearch,
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const r = await fetchImpl(`${HOSTS[config.entorno].ident}${RUTA_TOKEN}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      client_id: config.appKey,
      code,
      grant_type: "authorization_code",
      redirect_uri: config.redirectUri,
      code_verifier: codeVerifier,
    }),
  });
  const cuerpo = (await r.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
  if (!r.ok || !cuerpo.access_token) {
    throw new ErrorFamilySearch(`FamilySearch no entregó el token: ${cuerpo.error_description ?? cuerpo.error ?? r.status}`, r.status);
  }
  return cuerpo.access_token;
}

/* ---------- Consultas ---------- */

export interface CriteriosBusqueda {
  nombre?: string;
  apellido: string;
  sexo?: "M" | "F";
  fechaNacimiento?: string;
  lugarNacimiento?: string;
  fechaDefuncion?: string;
  lugarDefuncion?: string;
  nombrePadre?: string;
  apellidoPadre?: string;
  nombreMadre?: string;
  apellidoMadre?: string;
  nombreConyuge?: string;
  apellidoConyuge?: string;
  cantidad?: number;
}

export interface PersonaArbolFS {
  id: string;
  nombre?: string;
  sexo?: string;
  nacimiento?: string;
  lugarNacimiento?: string;
  defuncion?: string;
  lugarDefuncion?: string;
  puntaje?: number;
  url: string;
}

export interface CoincidenciaRegistro {
  titulo: string;
  confianza?: number;
  url?: string;
}

interface EntradaAtom {
  id?: string;
  title?: string;
  score?: number;
  confidence?: number;
  links?: Record<string, { href?: string }>;
  content?: { gedcomx?: { persons?: { id?: string; display?: Record<string, string> }[] } };
}

export class ClienteFamilySearch {
  constructor(
    private readonly token: string,
    readonly entorno: EntornoFamilySearch = "beta",
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async pedir(ruta: string): Promise<{ entries?: EntradaAtom[] } | undefined> {
    const r = await this.fetchImpl(`${HOSTS[this.entorno].api}${ruta}`, {
      headers: { Authorization: `Bearer ${this.token}`, Accept: ATOM_JSON },
    });
    if (r.status === 204) return undefined;
    if (r.status === 401) throw new ErrorFamilySearch("La sesión de FamilySearch venció: hay que volver a iniciar sesión.", 401);
    if (r.status === 429) throw new ErrorFamilySearch("FamilySearch pidió esperar (demasiadas consultas). Intenta más tarde.", 429);
    if (!r.ok) throw new ErrorFamilySearch(`FamilySearch respondió ${r.status}: ${r.headers.get("warning") ?? ""}`.trim(), r.status);
    return (await r.json()) as { entries?: EntradaAtom[] };
  }

  /** Busca personas en el Family Tree (árbol colaborativo: solo pistas). */
  async buscarEnArbol(c: CriteriosBusqueda): Promise<PersonaArbolFS[]> {
    const q: Record<string, string | undefined> = {
      "q.givenName": c.nombre,
      "q.surname": c.apellido,
      "q.sex": c.sexo === "M" ? "Male" : c.sexo === "F" ? "Female" : undefined,
      "q.birthLikeDate": c.fechaNacimiento,
      "q.birthLikePlace": c.lugarNacimiento,
      "q.deathLikeDate": c.fechaDefuncion,
      "q.deathLikePlace": c.lugarDefuncion,
      "q.fatherGivenName": c.nombrePadre,
      "q.fatherSurname": c.apellidoPadre,
      "q.motherGivenName": c.nombreMadre,
      "q.motherSurname": c.apellidoMadre,
      "q.spouseGivenName": c.nombreConyuge,
      "q.spouseSurname": c.apellidoConyuge,
    };
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v) params.set(k, v);
    params.set("count", String(Math.min(Math.max(c.cantidad ?? 10, 1), 20)));
    const datos = await this.pedir(`/platform/tree/search?${params}`);
    return (datos?.entries ?? []).flatMap((e) => {
      const p = e.content?.gedcomx?.persons?.find((x) => x.id === e.id) ?? e.content?.gedcomx?.persons?.[0];
      const id = p?.id ?? e.id;
      if (!id) return [];
      const d = p?.display ?? {};
      return [
        {
          id,
          nombre: d.name,
          sexo: d.gender,
          nacimiento: d.birthDate,
          lugarNacimiento: d.birthPlace,
          defuncion: d.deathDate,
          lugarDefuncion: d.deathPlace,
          puntaje: e.score,
          url: `${HOSTS[this.entorno].web}/tree/person/details/${id}`,
        },
      ];
    });
  }

  /**
   * Registros históricos que FamilySearch relaciona con una persona del árbol.
   * Solo título, confianza y enlace: el registro se abre en FamilySearch.
   */
  async coincidenciasEnRegistros(personaId: string): Promise<CoincidenciaRegistro[]> {
    if (!/^[A-Z0-9-]{4,12}$/i.test(personaId)) throw new ErrorFamilySearch(`Id de FamilySearch no válido: ${personaId}`);
    const datos = await this.pedir(`/platform/tree/persons/${personaId}/matches?collection=records`);
    return (datos?.entries ?? []).map((e) => ({
      titulo: e.title ?? "(registro sin título)",
      confianza: e.confidence ?? e.score,
      url: e.links?.["persistent"]?.href ?? e.links?.["alternate"]?.href ?? e.id,
    }));
  }
}
