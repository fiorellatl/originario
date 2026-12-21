"use client";

import { useCallback, useEffect, useState } from "react";
import type { Vista } from "@/src/web/vista";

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

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/investigaciones/${id}`, { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) setError(j.error ?? "No se pudo cargar.");
    else setVista(j as Vista);
  }, [id]);

  useEffect(() => {
    void cargar();
    const t = setInterval(() => void cargar(), 4000);
    return () => clearInterval(t);
  }, [cargar]);

  async function subir(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setErrorSubida(undefined);
    setSubiendo(true);
    const fd = new FormData(ev.currentTarget);
    const r = await fetch(`/api/investigaciones/${id}/documentos`, { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setSubiendo(false);
    if (!r.ok) setErrorSubida(j.error ?? "No se pudo subir.");
    else {
      (ev.target as HTMLFormElement).reset();
      void cargar();
    }
  }

  if (error) return <p className="error">{error}</p>;
  if (!vista) return <p className="estado"><span className="punto" />Cargando…</p>;

  const investigando = vista.estado === "investigando";
  return (
    <>
      <h1 style={{ fontSize: 44 }}>{vista.titulo}</h1>
      <p className="estado" aria-live="polite">
        <span className={`punto ${investigando ? "" : "listo"}`} />
        {investigando ? "Investigando… puedes dejar esta página abierta o volver más tarde con este mismo enlace." : vista.estado === "listo" ? "Búsqueda terminada." : vista.error}
      </p>

      <div className="rejilla">
        <div style={{ display: "grid", gap: 24 }}>
          <section className="tarjeta">
            <h2>Tu árbol</h2>
            <div className="cifras">
              {(["CONFIRMADO", "MUY_PROBABLE", "POSIBLE", "NO_VERIFICADO"] as const).map((n) => (
                <div key={n}><strong>{vista.conteo[n]}</strong>{ETIQUETA[n]}</div>
              ))}
            </div>
            <ul className="arbol-lista">
              {vista.personas.map((p) => (
                <li key={p.id} style={{ paddingLeft: Math.min(p.generacion, 4) * 14 }}>
                  <div>
                    <div className="gen">{GENERACION[p.generacion] ?? `Generación ${p.generacion}`}</div>
                    <div className="persona-nombre">{p.nombre}</div>
                    {(p.anios || p.lugar) && <div className="meta">{[p.anios, p.lugar].filter(Boolean).join(" · ")}</div>}
                    {p.viva && p.generacion > 0 && <div className="meta">Persona viva: no se investiga.</div>}
                  </div>
                  {p.nivelVinculo && <span className={`nivel nivel-${p.nivelVinculo}`} title="Qué tan probado está este vínculo">{ETIQUETA[p.nivelVinculo]}</span>}
                </li>
              ))}
            </ul>
          </section>

          {vista.resumen && (
            <section className="tarjeta">
              <h2>Lo que encontramos</h2>
              <div className="resumen">{vista.resumen}</div>
            </section>
          )}

          <section className="tarjeta">
            <h2>Tu dossier</h2>
            <p className="meta">Un documento para imprimir o guardar como PDF, con el árbol, una ficha por persona y todas las fuentes. Los familiares vivos aparecen solo con su nombre.</p>
            <a className="boton" href={`/api/investigaciones/${id}/dossier`} target="_blank" rel="noopener">Abrir el dossier</a>
          </section>
        </div>

        <div style={{ display: "grid", gap: 24 }}>
          <section className="tarjeta">
            <h2>Ayúdanos a encontrar más</h2>
            <p className="meta">Muchos registros (bautizos, matrimonios, defunciones) están en FamilySearch, que es gratis pero pide una cuenta. Abre estas búsquedas con la tuya, y si encuentras el registro de alguien, súbenos una captura.</p>
            {familySearchDisponible ? (
              <p><a className="boton secundario" href={`/api/familysearch/conectar?i=${id}`}>Conectar mi cuenta de FamilySearch</a></p>
            ) : (
              <p className="aviso">Pronto podrás conectar tu cuenta de FamilySearch para que el investigador busque directamente.</p>
            )}
            {vista.busquedas.length > 0 ? (
              <ul className="busquedas">
                {vista.busquedas.map((b) => (
                  <li key={b.personaId}>
                    <a href={b.url} target="_blank" rel="noopener"><strong>{b.persona}</strong></a>
                    {b.descripcion && <div className="meta">{b.descripcion}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="meta">Cuando el árbol tenga antepasados, aquí aparecerán búsquedas listas.</p>
            )}
            <form className="subida" onSubmit={subir} style={{ marginTop: 16 }}>
              <label>Fotos o PDF de actas, partidas o capturas<input type="file" name="archivo" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" multiple required /></label>
              <label>¿De quién es y dónde lo encontraste? (opcional)<textarea name="nota" maxLength={2000} style={{ minHeight: 70 }} /></label>
              {errorSubida && <p className="error" role="alert">{errorSubida}</p>}
              <div><button className="boton" type="submit" disabled={subiendo || investigando}>{subiendo ? "Subiendo…" : investigando ? "Espera a que termine la búsqueda" : "Subir y seguir investigando"}</button></div>
              {vista.documentos > 0 && <p className="meta">Documentos recibidos: {vista.documentos}</p>}
            </form>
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

          <section className="tarjeta">
            <h2>Cómo va</h2>
            <ul className="avances">
              {[...vista.avances].reverse().map((a, i) => (
                <li key={i}><time>{new Date(a.t).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}</time>{a.texto}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
