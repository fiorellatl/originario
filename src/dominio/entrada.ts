import { z } from "zod";
import { Expediente } from "./expediente.js";

/**
 * Formato simple para cargar lo que la familia ya sabe (el formulario de la web
 * producirá lo mismo). Todo entra como NO_VERIFICADO, citando el testimonio.
 */

const evento = z.object({ fecha: z.string().optional(), lugar: z.string().optional() }).strict();

export const esquemaDatosIniciales = z
  .object({
    titulo: z.string(),
    informante: z.string().describe("Quién da los datos, para registrar el testimonio"),
    raiz: z.string().describe("clave de la persona desde la que se arma el árbol"),
    personas: z.array(
      z
        .object({
          clave: z.string(),
          nombres: z.string(),
          apellidoPaterno: z.string(),
          apellidoMaterno: z.string().optional(),
          sexo: z.enum(["M", "F"]).optional(),
          viva: z.boolean().nullable().optional(),
          nacimiento: evento.optional(),
          defuncion: evento.optional(),
          padre: z.string().optional(),
          madre: z.string().optional(),
          notas: z.string().optional(),
        })
        .strict(),
    ),
  })
  .strict();

export type DatosIniciales = z.infer<typeof esquemaDatosIniciales>;

export function expedienteDesdeDatosIniciales(entrada: unknown, hoy = new Date()): Expediente {
  const d = esquemaDatosIniciales.parse(entrada);
  const e = new Expediente({ titulo: d.titulo });
  const testimonio = e.agregarFuente({
    titulo: `Testimonio de ${d.informante}`,
    categoria: "testimonio",
    formato: "resumen",
    fechaConsulta: hoy.toISOString().slice(0, 10),
    observaciones: "Datos aportados de memoria al iniciar la investigación.",
  });
  const cita = [{ fuenteId: testimonio.id }];
  const ids = new Map<string, string>();

  for (const p of d.personas) {
    if (ids.has(p.clave)) throw new Error(`clave repetida: ${p.clave}`);
    const persona = e.agregarPersona(
      {
        nombres: p.nombres,
        apellidoPaterno: p.apellidoPaterno,
        apellidoMaterno: p.apellidoMaterno,
        sexo: p.sexo,
        viva: p.viva ?? null,
        notas: p.notas,
      },
      { esPersonaDistinta: true },
    );
    ids.set(p.clave, persona.id);
  }
  const id = (clave: string) => {
    const x = ids.get(clave);
    if (!x) throw new Error(`no hay ninguna persona con clave "${clave}"`);
    return x;
  };
  e.datos.raizId = id(d.raiz);

  for (const p of d.personas) {
    const sujetoId = id(p.clave);
    const base = { nivel: "NO_VERIFICADO" as const, citas: cita, origen: "usuario" as const, razonamiento: `Según ${d.informante}.` };
    if (p.nacimiento) e.agregarAfirmacion({ ...base, tipo: "nacimiento", sujetoId, ...p.nacimiento });
    if (p.defuncion) e.agregarAfirmacion({ ...base, tipo: "defuncion", sujetoId, ...p.defuncion });
    if (p.padre) e.agregarAfirmacion({ ...base, tipo: "padre_de", sujetoId: id(p.padre), objetoId: sujetoId });
    if (p.madre) e.agregarAfirmacion({ ...base, tipo: "madre_de", sujetoId: id(p.madre), objetoId: sujetoId });
  }
  return e;
}
