"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const PARIENTES = [
  { rol: "padre", titulo: "Tu papá" },
  { rol: "madre", titulo: "Tu mamá" },
  { rol: "abuelo_paterno", titulo: "Abuelo paterno (papá de tu papá)" },
  { rol: "abuela_paterna", titulo: "Abuela paterna (mamá de tu papá)" },
  { rol: "abuelo_materno", titulo: "Abuelo materno (papá de tu mamá)" },
  { rol: "abuela_materna", titulo: "Abuela materna (mamá de tu mamá)" },
] as const;

type Datos = Record<string, string>;

export default function Formulario({ pideCodigo = false }: { pideCodigo?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [enviando, setEnviando] = useState(false);

  async function enviar(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setError(undefined);
    const fd = new FormData(ev.currentTarget);
    const v = (k: string) => String(fd.get(k) ?? "").trim();
    const pariente = (rol: string): Datos => ({
      nombres: v(`${rol}.nombres`),
      apellidoPaterno: v(`${rol}.apellidoPaterno`),
      apellidoMaterno: v(`${rol}.apellidoMaterno`),
      viva: v(`${rol}.viva`) || "no_se",
      anioNacimiento: v(`${rol}.anioNacimiento`),
      lugarNacimiento: v(`${rol}.lugarNacimiento`),
      anioDefuncion: v(`${rol}.anioDefuncion`),
    });
    const cuerpo = {
      tu: { nombres: v("tu.nombres"), apellidoPaterno: v("tu.apellidoPaterno"), apellidoMaterno: v("tu.apellidoMaterno"), lugarNacimiento: v("tu.lugarNacimiento") },
      parientes: Object.fromEntries(PARIENTES.map((p) => [p.rol, pariente(p.rol)])),
      recuerdos: v("recuerdos"),
      consentimientoVivos: fd.get("consentimientoVivos") === "on",
      consentimientoMetodo: fd.get("consentimientoMetodo") === "on",
      codigoAcceso: v("codigoAcceso"),
    };
    setEnviando(true);
    try {
      const r = await fetch("/api/investigaciones", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
      const j = (await r.json()) as { id?: string; error?: string };
      if (!r.ok || !j.id) throw new Error(j.error ?? "No se pudo empezar la investigación.");
      router.push(`/i/${j.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  return (
    <form className="formulario" onSubmit={enviar}>
      <fieldset>
        <legend>Tú</legend>
        <p className="ayuda">Tus datos no se investigan ni se publican: solo sirven de punto de partida.</p>
        <div className="fila">
          <label>Nombres<input type="text" name="tu.nombres" required autoComplete="given-name" /></label>
          <label>Primer apellido<input type="text" name="tu.apellidoPaterno" required /></label>
          <label>Segundo apellido<input type="text" name="tu.apellidoMaterno" /></label>
          <label>Dónde naciste<input type="text" name="tu.lugarNacimiento" placeholder="Ciudad, país" /></label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Tu familia</legend>
        <p className="ayuda">Completa lo que sepas. Un año aproximado («c. 1928») o una ciudad ya ayudan mucho.</p>
        <div className="parientes">
          {PARIENTES.map((p, i) => (
            <details className="pariente" key={p.rol} open={i < 2}>
              <summary>{p.titulo}</summary>
              <div className="fila">
                <label>Nombres<input type="text" name={`${p.rol}.nombres`} /></label>
                <label>Primer apellido<input type="text" name={`${p.rol}.apellidoPaterno`} /></label>
                <label>Segundo apellido<input type="text" name={`${p.rol}.apellidoMaterno`} /></label>
                <label>
                  ¿Vive?
                  <select name={`${p.rol}.viva`} defaultValue="no_se">
                    <option value="no_se">No sé</option>
                    <option value="si">Sí</option>
                    <option value="no">Falleció</option>
                  </select>
                </label>
                <label>Año de nacimiento<input type="text" name={`${p.rol}.anioNacimiento`} placeholder="c. 1928" inputMode="numeric" /></label>
                <label>Lugar de nacimiento<input type="text" name={`${p.rol}.lugarNacimiento`} placeholder="Ciudad, región, país" /></label>
                <label>Año de fallecimiento<input type="text" name={`${p.rol}.anioDefuncion`} inputMode="numeric" /></label>
              </div>
            </details>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Lo que se cuenta en la familia</legend>
        <p className="ayuda">Historias, apellidos escritos de otra forma, un pariente famoso, de dónde llegaron los bisabuelos... Se usan como pistas.</p>
        <label>Recuerdos<textarea name="recuerdos" maxLength={3000} /></label>
      </fieldset>

      <fieldset>
        <legend>Antes de empezar</legend>
        <div className="fila" style={{ gridTemplateColumns: "1fr" }}>
          <label className="check">
            <input type="checkbox" name="consentimientoVivos" required />
            Tengo permiso para compartir los datos de los familiares vivos que escribí. Sus datos no se investigan ni aparecen en el dossier, salvo su nombre.
          </label>
          <label className="check">
            <input type="checkbox" name="consentimientoMetodo" required />
            Entiendo que es una investigación automática: lo que no esté probado por documentos aparecerá como pista, no como hecho.
          </label>
        </div>
        {pideCodigo && (
          <div className="fila" style={{ gridTemplateColumns: "minmax(0, 18rem)" }}>
            <label>
              Código de acceso
              <input name="codigoAcceso" autoComplete="off" required />
              <small>Por ahora la web está en prueba: pide el código a quien te compartió el enlace.</small>
            </label>
          </div>
        )}
      </fieldset>

      {error && <p className="error" role="alert">{error}</p>}
      <div>
        <button className="boton" type="submit" disabled={enviando}>{enviando ? "Empezando…" : "Empezar la investigación"}</button>
      </div>
    </form>
  );
}
