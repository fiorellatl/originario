import { construirArbol } from "../dominio/arbol.js";
import { nombreCompleto } from "../dominio/expediente.js";
import { seTrataComoViva } from "../dominio/privacidad.js";
import type { DatosExpediente, NivelEvidencia } from "../dominio/tipos.js";
import { sigueActiva, type Registro } from "./almacen.js";
import { busquedasSugeridas, type BusquedaSugerida } from "./enlaces.js";

/** Lo que la página de seguimiento puede mostrar. Nada de vivos salvo su nombre. */
export interface Vista {
  id: string;
  titulo: string;
  estado: Registro["estado"];
  avances: Registro["avances"];
  resumen?: string;
  error?: string;
  personas: {
    id: string;
    nombre: string;
    generacion: number;
    viva: boolean;
    anios?: string;
    lugar?: string;
    nivelVinculo?: NivelEvidencia;
  }[];
  conteo: Record<NivelEvidencia, number>;
  pendientes: { descripcion: string; detalle?: string; prioridad: string }[];
  busquedas: BusquedaSugerida[];
  documentos: number;
}

export function armarVista(r: Registro, datos: DatosExpediente): Vista {
  const arbol = construirArbol(datos, datos.raizId, 4, { incluirNoRespaldadas: true });
  const vivos = new Set(datos.personas.filter((p) => seTrataComoViva(p, datos)).map((p) => p.id));
  const vinculo = new Map<string, NivelEvidencia>();
  for (const n of arbol.nodos) {
    if (n.padre) vinculo.set(n.padre.personaId, n.padre.nivel);
    if (n.madre) vinculo.set(n.madre.personaId, n.madre.nivel);
  }
  const anio = (f?: string) => f?.match(/\d{4}/)?.[0];
  const conteo = { CONFIRMADO: 0, MUY_PROBABLE: 0, POSIBLE: 0, NO_VERIFICADO: 0, CONTRADICHO: 0 } as Record<NivelEvidencia, number>;
  for (const a of datos.afirmaciones) if (!vivos.has(a.sujetoId)) conteo[a.nivel]++;
  return {
    id: r.id,
    titulo: datos.titulo,
    // Si una investigación lleva 20 minutos sin novedades, se cayó.
    estado: r.estado === "investigando" && !sigueActiva(r) ? "error" : r.estado,
    avances: r.avances.slice(-40),
    resumen: r.estado === "listo" ? r.resumen : undefined,
    error: r.estado === "error" || (r.estado === "investigando" && !sigueActiva(r)) ? "La investigación se detuvo. Puedes intentarlo de nuevo subiendo un documento." : undefined,
    personas: arbol.nodos.map((n) => {
      const p = datos.personas.find((x) => x.id === n.personaId)!;
      const viva = vivos.has(p.id);
      const nac = anio(n.nacimiento?.fecha);
      const def = anio(n.defuncion?.fecha);
      return {
        id: p.id,
        nombre: nombreCompleto(p).replace(/\(nombre desconocido\)\s*/, "").replace(/\(apellido desconocido\)/, "").trim(),
        generacion: n.generacion,
        viva,
        anios: viva ? undefined : nac && def ? `${nac} – ${def}` : nac ? `n. ${nac}` : def ? `† ${def}` : undefined,
        lugar: viva ? undefined : n.nacimiento?.lugar?.split(",")[0],
        nivelVinculo: vinculo.get(p.id),
      };
    }),
    conteo,
    pendientes: datos.pendientes
      .filter((p) => p.tipo !== "busqueda_agente")
      .sort((a, b) => ["alta", "media", "baja"].indexOf(a.prioridad) - ["alta", "media", "baja"].indexOf(b.prioridad))
      .slice(0, 8)
      .map((p) => ({ descripcion: p.descripcion, detalle: p.detalle, prioridad: p.prioridad })),
    busquedas: busquedasSugeridas(datos),
    documentos: r.documentos.length,
  };
}
