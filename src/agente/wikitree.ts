/**
 * Cliente mínimo de la API pública de WikiTree (solo lectura, perfiles públicos).
 * Documentación: https://github.com/wikitree/wikitree-api
 *
 * WikiTree es un árbol colaborativo: sirve como pista, nunca como prueba.
 */

const URL_API = "https://api.wikitree.com/api.php";
const APP_ID = "Originario";
const CAMPOS = [
  "Id", "Name", "FirstName", "MiddleName", "LastNameAtBirth", "LastNameCurrent",
  "BirthDate", "DeathDate", "BirthLocation", "DeathLocation", "Gender", "Father", "Mother",
].join(",");

export interface BusquedaWikiTree {
  nombre?: string;
  apellido: string;
  fechaNacimiento?: string;
  lugarNacimiento?: string;
  nombrePadre?: string;
  apellidoPadre?: string;
  nombreMadre?: string;
  apellidoMadre?: string;
  limite?: number;
}

export interface PerfilWikiTree {
  id?: number;
  clave?: string;
  url?: string;
  nombre?: string;
  apellidoNacimiento?: string;
  nacimiento?: string;
  lugarNacimiento?: string;
  defuncion?: string;
  lugarDefuncion?: string;
}

async function llamar(parametros: Record<string, string>): Promise<unknown> {
  const cuerpo = new URLSearchParams({ appId: APP_ID, ...parametros });
  const respuesta = await fetch(URL_API, { method: "POST", body: cuerpo });
  if (!respuesta.ok) throw new Error(`WikiTree respondió ${respuesta.status}`);
  return respuesta.json();
}

function perfil(m: Record<string, unknown>): PerfilWikiTree {
  const clave = typeof m.Name === "string" ? m.Name : undefined;
  const texto = (v: unknown) => (typeof v === "string" && v && v !== "0000-00-00" ? v : undefined);
  return {
    id: typeof m.Id === "number" ? m.Id : undefined,
    clave,
    url: clave ? `https://www.wikitree.com/wiki/${encodeURIComponent(clave)}` : undefined,
    nombre: [texto(m.FirstName), texto(m.MiddleName)].filter(Boolean).join(" ") || undefined,
    apellidoNacimiento: texto(m.LastNameAtBirth),
    nacimiento: texto(m.BirthDate),
    lugarNacimiento: texto(m.BirthLocation),
    defuncion: texto(m.DeathDate),
    lugarDefuncion: texto(m.DeathLocation),
  };
}

export async function buscarEnWikiTree(b: BusquedaWikiTree): Promise<{ total: number; perfiles: PerfilWikiTree[] }> {
  const parametros: Record<string, string> = {
    action: "searchPerson",
    LastName: b.apellido,
    fields: CAMPOS,
    limit: String(Math.min(Math.max(b.limite ?? 10, 1), 25)),
  };
  if (b.nombre) parametros.FirstName = b.nombre;
  if (b.fechaNacimiento) parametros.BirthDate = b.fechaNacimiento;
  if (b.lugarNacimiento) parametros.BirthLocation = b.lugarNacimiento;
  if (b.nombrePadre) parametros.fatherFirstName = b.nombrePadre;
  if (b.apellidoPadre) parametros.fatherLastName = b.apellidoPadre;
  if (b.nombreMadre) parametros.motherFirstName = b.nombreMadre;
  if (b.apellidoMadre) parametros.motherLastName = b.apellidoMadre;

  const datos = await llamar(parametros);
  const primero = (Array.isArray(datos) ? datos[0] : datos) as { matches?: unknown[]; total?: number } | undefined;
  const matches = Array.isArray(primero?.matches) ? primero!.matches : [];
  return {
    total: typeof primero?.total === "number" ? primero.total : matches.length,
    perfiles: matches.map((m) => perfil(m as Record<string, unknown>)),
  };
}
