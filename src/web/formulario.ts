import { z } from "zod";
import type { DatosIniciales } from "../dominio/entrada.js";

/**
 * Lo que envía el formulario de la web y cómo se convierte en datos iniciales.
 * Cada pariente es opcional; basta con el nombre de quien busca.
 */

const texto = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);

const pariente = z.object({
  nombres: texto(80),
  apellidoPaterno: texto(60),
  apellidoMaterno: texto(60),
  viva: z.enum(["si", "no", "no_se"]).optional(),
  anioNacimiento: texto(20),
  lugarNacimiento: texto(120),
  anioDefuncion: texto(20),
});

export const ROLES = ["padre", "madre", "abuelo_paterno", "abuela_paterna", "abuelo_materno", "abuela_materna"] as const;
export type Rol = (typeof ROLES)[number];

export const esquemaFormulario = z.object({
  tu: z.object({
    nombres: z.string().trim().min(1, "Escribe tu nombre").max(80),
    apellidoPaterno: z.string().trim().min(1, "Escribe tu primer apellido").max(60),
    apellidoMaterno: texto(60),
    lugarNacimiento: texto(120),
  }),
  parientes: z.object(Object.fromEntries(ROLES.map((r) => [r, pariente.optional()])) as Record<Rol, z.ZodOptional<typeof pariente>>),
  recuerdos: texto(3000),
  consentimientoVivos: z.literal(true, { message: "Necesitamos tu permiso para usar datos de familiares vivos" }),
  consentimientoMetodo: z.literal(true, { message: "Confirma que entiendes cómo funciona la investigación" }),
  codigoAcceso: z.string().max(100).optional(),
});

export type Formulario = z.infer<typeof esquemaFormulario>;

const SEXO: Record<Rol, "M" | "F"> = {
  padre: "M",
  madre: "F",
  abuelo_paterno: "M",
  abuela_paterna: "F",
  abuelo_materno: "M",
  abuela_materna: "F",
};

/** Convierte "1928", "c. 1928", "1927-1928" en fecha GEDCOM. */
export function fechaGedcom(v?: string): string | undefined {
  if (!v) return undefined;
  const anios = [...v.matchAll(/\b(1[5-9]\d\d|20\d\d)\b/g)].map((m) => m[1]);
  if (anios.length >= 2) return `BET ${anios[0]} AND ${anios[1]}`;
  if (anios.length === 1) return /c\.|aprox|cerca|hacia|~/i.test(v) ? `ABT ${anios[0]}` : anios[0];
  return undefined;
}

export function datosDesdeFormulario(f: Formulario): DatosIniciales {
  const nombreTu = [f.tu.nombres, f.tu.apellidoPaterno, f.tu.apellidoMaterno].filter(Boolean).join(" ");
  const personas: DatosIniciales["personas"] = [];
  const existe = (r: Rol) => {
    const p = f.parientes[r];
    return !!(p && (p.nombres || p.apellidoPaterno));
  };
  const padres: Record<string, [Rol, Rol]> = {
    tu: ["padre", "madre"],
    padre: ["abuelo_paterno", "abuela_paterna"],
    madre: ["abuelo_materno", "abuela_materna"],
  };
  personas.push({
    clave: "tu",
    nombres: f.tu.nombres,
    apellidoPaterno: f.tu.apellidoPaterno,
    apellidoMaterno: f.tu.apellidoMaterno,
    viva: true,
    nacimiento: f.tu.lugarNacimiento ? { lugar: f.tu.lugarNacimiento } : undefined,
    padre: existe("padre") ? "padre" : undefined,
    madre: existe("madre") ? "madre" : undefined,
  });
  for (const r of ROLES) {
    const p = f.parientes[r];
    if (!p || !existe(r)) continue;
    const nac = fechaGedcom(p.anioNacimiento);
    const def = fechaGedcom(p.anioDefuncion);
    const [pa, ma] = padres[r] ?? [];
    personas.push({
      clave: r,
      nombres: p.nombres ?? "(nombre desconocido)",
      apellidoPaterno: p.apellidoPaterno ?? "(apellido desconocido)",
      apellidoMaterno: p.apellidoMaterno,
      sexo: SEXO[r],
      viva: p.viva === "si" ? true : p.viva === "no" || def ? false : null,
      nacimiento: nac || p.lugarNacimiento ? { fecha: nac, lugar: p.lugarNacimiento } : undefined,
      defuncion: def ? { fecha: def } : undefined,
      padre: pa && existe(pa) ? pa : undefined,
      madre: ma && existe(ma) ? ma : undefined,
    });
  }
  const apellidos = [f.tu.apellidoPaterno, f.tu.apellidoMaterno].filter(Boolean).join(" ");
  return { titulo: `Familia ${apellidos}`, informante: nombreTu, raiz: "tu", personas };
}
