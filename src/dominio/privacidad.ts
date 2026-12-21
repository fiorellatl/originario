import { anioAproximado } from "./fechas.js";
import type { DatosExpediente, Persona } from "./tipos.js";

/** Años desde el nacimiento a partir de los cuales se presume fallecida a una persona sin datos. */
const ANIOS_PRESUNCION = 100;

/**
 * Una persona se trata como viva (y se protege) salvo que se sepa que murió,
 * haya una defunción registrada, o haya nacido hace más de 100 años.
 */
export function seTrataComoViva(p: Persona, datos: DatosExpediente, hoy = new Date()): boolean {
  if (p.viva === true) return true;
  if (p.viva === false) return false;
  const tieneDefuncion = datos.afirmaciones.some(
    (a) => a.sujetoId === p.id && (a.tipo === "defuncion" || a.tipo === "sepultura") && a.nivel !== "CONTRADICHO",
  );
  if (tieneDefuncion) return false;
  const nacimiento = datos.afirmaciones.find(
    (a) => a.sujetoId === p.id && (a.tipo === "nacimiento" || a.tipo === "bautismo") && a.fecha,
  );
  const anio = anioAproximado(nacimiento?.fecha);
  if (anio !== undefined && hoy.getFullYear() - anio > ANIOS_PRESUNCION) return false;
  return true;
}
