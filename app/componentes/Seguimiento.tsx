"use client";

import { Check, Copy, ExternalLink, FileText, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Vista } from "@/src/web/vista";
import Formas from "./Formas";

/* Pattern 2 — Detail: una investigación.
   Mientras se investiga, la espera es tranquila: una forma que respira,
   una sola frase de avance a la vez y la tranquilidad de poder volver después. */

const ETIQUETA: Record<string, string> = {
  CONFIRMADO: "Confirmado",
  MUY_PROBABLE: "Muy probable",
  POSIBLE: "Posible",
  NO_VERIFICADO: "Por verificar",
  CONTRADICHO: "Contradicho",
};
const GENERACION = ["Tú", "Padres", "Abuelos", "Bisabuelos", "Tatarabuelos"];

export default function Seguimiento({ id, familySearchDisponible }: { id: string; familySearchDisponible: boolean }) {
  const [vista, setVista] = useState<Vista>();
  const [error, setError] = useState<string>();
  const [subiendo, setSubiendo] = useState(false);
  const [errorSubida, setErrorSubida] = useState<string>();
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [copiado, setCopiado] = useState(false);
  const formSubida = useRef<HTMLFormElement>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(`/api/investigaciones/${id}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) setError(j.error ?? "No pudimos cargar esta investigación.");
      else { setVista(j as Vista); setError(undefined); }
    } catch {
      /* sin conexión por un momento: lo intentamos en la próxima vuelta */
    }
  }, [id]);

  const investigando = vista?.estado === "investigando";
  useEffect(() => {
    void cargar();
    const t = setInterval(() => void cargar(), investigando === false ? 30000 : 6000);
    return () => clearInterval(t);
  }, [cargar, investigando]);

  async function copiarEnlace() {
    await navigator.clipboard?.writeText(window.location.href).catch(() => undefined);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  }

  async function subir(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setErrorSubida(undefined);
    const fd = new FormData(ev.currentTarget);
    if (!fd.getAll("archivo").some((f) => f instanceof File && f.size > 0)) {
      setErrorSubida("Elige al menos una foto o un PDF.");
      return;
    }
    setSubiendo(true);
    const r = await fetch(`/api/investigaciones/${id}/documentos`, { method: "POST", body: fd }).catch(() => undefined);
    const j = r ? await r.json().catch(() => ({})) : {};
    setSubiendo(false);
    if (!r || !r.ok) setErrorSubida((j as { error?: string }).error ?? "No pudimos subirlo. Revisa tu conexión e inténtalo otra vez.");
    else {
      formSubida.current?.reset();
      setElegidos([]);
      void cargar();
    }
  }

  if (error) return <div className="ficha-cabecera"><h1>No encontramos esta investigación</h1><p className="meta" style={{ marginTop: 8 }}>{error}</p></div>;
  if (!vista) return <p className="cargando" role="status">Abriendo tu investigación…</p>;

  const ultimo = vista.avances.at(-1)?.texto;
  const totalAvances = vista.avances.length;

  return (
    <>
      <header className="ficha-cabecera">
        <h1>{vista.titulo}</h1>
        {!investigando && (
          <p className="estado-linea" role="status">
            <span className="marca-estado" aria-hidden="true" style={vista.estado === "error" ? { background: "var(--ambar)" } : undefined} />
            {vista.estado === "listo" ? "Esta búsqueda terminó. Lo encontrado está guardado." : vista.error}
          </p>
        )}
      </header>

      {investigando && (
        <section className="espera" aria-live="polite">
          <Formas variante="espera" />
          <div className="respira" aria-hidden="true"><span className="r1" /><span className="r2" /></div>
          <div style={{ position: "relative", zIndex: 1 }}>
            <h2>Estamos buscando a tu familia</h2>
            <p>Revisamos archivos y registros con calma. Suele tomar entre 5 y 15 minutos.</p>
            <p className="ultimo" key={totalAvances}>{ultimo ?? "Preparando la búsqueda."}</p>
            <div className="acciones">
              <button type="button" className="boton secundario" onClick={copiarEnlace}>
                {copiado ? <Check size={20} aria-hidden="true" /> : <Copy size={20} aria-hidden="true" />}
                {copiado ? "Enlace copiado" : "Copiar enlace"}
              </button>
              <span className="meta">Puedes cerrar esta página. Con este enlace vuelves cuando quieras.</span>
            </div>
          </div>
        </section>
      )}

      <div className="rejilla">
        <div className="columna">
          <section className="tarjeta">
            <h2>Tu árbol</h2>
            <p className="sub">Cada vínculo dice qué tan probado está.</p>
            <div className="cifras">
              {(["CONFIRMADO", "MUY_PROBABLE", "POSIBLE", "NO_VERIFICADO"] as const).map((n) => (
                <div key={n}><strong>{vista.conteo[n]}</strong>{ETIQUETA[n]}</div>
              ))}
            </div>
            <ul className="arbol-lista">
              {vista.personas.map((p) => (
                <li key={p.id} style={{ paddingLeft: Math.min(p.generacion, 4) * 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="gen">{GENERACION[p.generacion] ?? `Generación ${p.generacion}`}</div>
                    <div className="persona-nombre">{p.nombre}</div>
                    {(p.anios || p.lugar) && <div className="meta">{[p.anios, p.lugar].filter(Boolean).join(" · ")}</div>}
                    {p.viva && p.generacion > 0 && <div className="meta">Persona viva: no se investiga.</div>}
                  </div>
                  {p.nivelVinculo && <span className={`nivel nivel-${p.nivelVinculo}`}>{ETIQUETA[p.nivelVinculo]}</span>}
                </li>
              ))}
            </ul>
          </section>

          {vista.resumen && (
            <section className="tarjeta">
              <h2>Lo que encontramos</h2>
              <p className="resumen" style={{ marginTop: 12 }}>{vista.resumen}</p>
            </section>
          )}

          <section className="tarjeta">
            <h2>Tu dossier</h2>
            <p className="sub" style={{ marginBottom: 16 }}>Para imprimir o guardar como PDF: el árbol, una ficha por persona y todas las fuentes. Los familiares vivos aparecen solo con su nombre.</p>
            <a className="boton" href={`/api/investigaciones/${id}/dossier`} target="_blank" rel="noopener">
              <FileText size={20} aria-hidden="true" />
              Abrir el dossier
            </a>
          </section>
        </div>

        <div className="columna">
          <section className="tarjeta">
            <h2>Ayúdanos a encontrar más</h2>
            <p className="sub">Muchos bautizos, matrimonios y defunciones están en FamilySearch. Es gratis, pero pide una cuenta. Abre estas búsquedas con la tuya y, si encuentras a alguien, súbenos una captura.</p>
            {familySearchDisponible && (
              <p style={{ marginTop: 16 }}>
                <a className="boton secundario" href={`/api/familysearch/conectar?i=${id}`}>Conectar mi cuenta de FamilySearch</a>
              </p>
            )}
            {vista.busquedas.length > 0 ? (
              <ul className="busquedas">
                {vista.busquedas.map((b) => (
                  <li key={b.personaId}>
                    <a href={b.url} target="_blank" rel="noopener">
                      <span>
                        <strong>{b.persona}</strong>
                        {b.descripcion && <span className="meta">{b.descripcion}</span>}
                      </span>
                      <ExternalLink size={20} aria-label="Se abre en FamilySearch" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="meta" style={{ marginTop: 12 }}>Cuando el árbol tenga antepasados, aquí aparecerán búsquedas listas para abrir.</p>
            )}
          </section>

          <section className="tarjeta">
            <h2>Sube un acta o una captura</h2>
            {investigando ? (
              <p className="sub">Cuando termine esta búsqueda podrás subir fotos o PDF y seguimos desde ahí.</p>
            ) : (
              <form ref={formSubida} onSubmit={subir} style={{ display: "grid", gap: 16, marginTop: 12 }} noValidate>
                <label className="zona-subida">
                  <input type="file" name="archivo" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" multiple
                    onChange={(e) => { setElegidos([...(e.target.files ?? [])].map((f) => f.name)); setErrorSubida(undefined); }} />
                  <Upload size={28} aria-hidden="true" />
                  {elegidos.length ? <span className="archivos-elegidos">{elegidos.join(", ")}</span> : <span>Elige fotos o PDF</span>}
                  <span className="ayuda">Hasta 5 archivos de 4 MB cada uno</span>
                </label>
                <div className="campo">
                  <label htmlFor="nota-doc">¿De quién es y dónde lo encontraste? <span className="opcional">(opcional)</span></label>
                  <textarea id="nota-doc" name="nota" maxLength={2000} style={{ minHeight: 96 }} placeholder="Partida de bautizo de mi abuelo, FamilySearch" />
                </div>
                {errorSubida && <p className="alerta" role="alert" style={{ marginTop: 0 }}>{errorSubida}</p>}
                <div>
                  <button className="boton" type="submit" aria-busy={subiendo}>{subiendo ? "Subiendo…" : "Subir y seguir buscando"}</button>
                </div>
                {vista.documentos > 0 && <p className="meta">Documentos recibidos: {vista.documentos}</p>}
              </form>
            )}
          </section>

          {vista.pendientes.length > 0 && (
            <section className="tarjeta">
              <h2>Pistas para seguir</h2>
              <ul className="avances">
                {vista.pendientes.map((p, i) => (
                  <li key={i}><strong style={{ color: "var(--tinta)" }}>{p.descripcion}</strong>{p.detalle && <div>{p.detalle}</div>}</li>
                ))}
              </ul>
            </section>
          )}

          {totalAvances > 0 && (
            <section className="tarjeta">
              <details className="desplegable">
                <summary>Todo lo que hicimos ({totalAvances})</summary>
                <ul className="avances">
                  {[...vista.avances].reverse().map((a, i) => (
                    <li key={i}><time>{new Date(a.t).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}</time>{a.texto}</li>
                  ))}
                </ul>
              </details>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
