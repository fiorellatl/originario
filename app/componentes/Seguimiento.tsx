"use client";

import { Check, Compass, Paperclip, ThumbsDown, ThumbsUp, RefreshCw, Copy, ExternalLink, FileText, HelpCircle, Landmark, MessageCircle, Quote, Search, Split, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Vista } from "@/src/web/vista";
import ArbolVivo, { NIVEL_TEXTO } from "./ArbolVivo";
import Formas from "./Formas";
import NotaInvestigador from "./NotaInvestigador";

/* Pattern 2 — Detail: una investigación.
   Mientras se investiga, la espera es tranquila: una forma que respira,
   una sola frase de avance a la vez y la tranquilidad de poder volver después. */

const ETIQUETA = NIVEL_TEXTO;
const PASO = {
  familysearch: { icono: Search, titulo: "Buscar en línea" },
  archivo: { icono: Landmark, titulo: "Pedir a un archivo" },
  familia: { icono: MessageCircle, titulo: "Preguntar en la familia" },
  otro: { icono: Compass, titulo: "Otras pistas" },
} as const;

export default function Seguimiento({ id, familySearchDisponible }: { id: string; familySearchDisponible: boolean }) {
  const [vista, setVista] = useState<Vista>();
  const [error, setError] = useState<string>();
  const [subiendo, setSubiendo] = useState(false);
  const [errorSubida, setErrorSubida] = useState<string>();
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [copiado, setCopiado] = useState(false);
  const [elegida, setElegida] = useState<string>();
  const [enviando, setEnviando] = useState<string>();
  const [errorRespuesta, setErrorRespuesta] = useState<string>();
  const notaDoc = useRef<HTMLTextAreaElement>(null);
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

  async function responder(cuerpo: Record<string, string>) {
    setEnviando(cuerpo.accion ?? cuerpo.valor);
    setErrorRespuesta(undefined);
    const r = await fetch(`/api/investigaciones/${id}/respuestas`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo),
    }).catch(() => undefined);
    const j = r ? await r.json().catch(() => ({})) : {};
    setEnviando(undefined);
    if (!r || !r.ok) setErrorRespuesta((j as { error?: string }).error ?? "No pudimos guardar tu respuesta. Revisa tu conexión e inténtalo otra vez.");
    else void cargar();
  }

  function tengoDocumento(nombre: string) {
    const t = notaDoc.current;
    if (t && !t.value) t.value = `Documento sobre ${nombre}: `;
    document.getElementById("subir")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => t?.focus({ preventScroll: true }), 400);
  }

  if (error) return <div className="ficha-cabecera"><h1>No encontramos esta investigación</h1><p className="meta" style={{ marginTop: 8 }}>{error}</p></div>;
  if (!vista) return <p className="cargando" role="status">Abriendo tu investigación…</p>;

  const conDatos = vista.personas.filter((p) => !p.viva && p.hallazgos.length > 0);
  const persona = vista.personas.find((p) => p.id === elegida && !p.viva)
    ?? [...conDatos].sort((a, b) => b.hallazgos.length - a.hallazgos.length)[0];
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

      {vista.personas.length > 0 && (
        <section className="tarjeta arbol-tarjeta" aria-labelledby="t-arbol">
          <div className="arbol-cabecera">
            <div>
              <h2 id="t-arbol">Tu árbol</h2>
              <p className="sub">{investigando ? "Se va armando mientras buscamos. " : ""}Toca a una persona para ver lo que encontramos y de dónde sale.</p>
            </div>
            <ul className="leyenda" aria-label="Qué tan probado está cada vínculo">
              {(["CONFIRMADO", "MUY_PROBABLE", "POSIBLE", "NO_VERIFICADO"] as const).map((n) => (
                <li key={n}><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" className={`vinculo-${n}`} /></svg>{ETIQUETA[n]}</li>
              ))}
            </ul>
          </div>
          <div className="arbol-marco">
            <ArbolVivo personas={vista.personas} investigando={investigando} elegido={persona?.id} onElegir={setElegida} />
          </div>
          {persona && (
            <div className="ficha-persona" aria-live="polite">
              <h3>{persona.nombre}</h3>
              {(persona.anios || persona.lugar) && <p className="meta">{[persona.anios, persona.lugar].filter(Boolean).join(" · ")}</p>}
              <div className="tu-respuesta">
                <p className="pregunta">¿Es parte de tu familia, tal como lo muestra el árbol?</p>
                <div className="botones-respuesta">
                  <button type="button" className={`boton secundario${persona.respuesta?.valor === "si" ? " marcado" : ""}`} aria-pressed={persona.respuesta?.valor === "si"}
                    onClick={() => responder({ personaId: persona.id, valor: persona.respuesta?.valor === "si" && !persona.respuesta.enviada ? "borrar" : "si" })} aria-busy={enviando === "si"}>
                    <ThumbsUp size={18} aria-hidden="true" />Sí, es correcto
                  </button>
                  <button type="button" className={`boton secundario${persona.respuesta?.valor === "no" ? " marcado" : ""}`} aria-pressed={persona.respuesta?.valor === "no"}
                    onClick={() => responder({ personaId: persona.id, valor: persona.respuesta?.valor === "no" && !persona.respuesta.enviada ? "borrar" : "no" })} aria-busy={enviando === "no"}>
                    <ThumbsDown size={18} aria-hidden="true" />No es así
                  </button>
                  <button type="button" className="boton texto" onClick={() => tengoDocumento(persona.nombre)}>
                    <Paperclip size={18} aria-hidden="true" />Tengo un documento
                  </button>
                </div>
                {persona.respuesta && (
                  <p className="meta">
                    {persona.respuesta.valor === "si" ? "Lo confirmas tú: queda como dato de la familia hasta que un documento lo pruebe." : "Dijiste que no es así: la próxima búsqueda revisa esta rama."}
                    {persona.respuesta.enviada ? " Ya lo tuvimos en cuenta." : ""}
                  </p>
                )}
                {errorRespuesta && <p className="alerta" role="alert">{errorRespuesta}</p>}
              </div>
              {persona.hallazgos.length === 0 ? (
                <p className="sub" style={{ marginTop: 8 }}>{investigando ? "Todavía estamos buscando datos de esta persona." : "Aún no encontramos datos con fuente para esta persona."}</p>
              ) : (
                <ul className="hallazgos">
                  {persona.hallazgos.map((h, i) => (
                    <li key={i}>
                      <div className="hallazgo-linea">
                        <span className="hallazgo-texto">{h.texto}</span>
                        <span className={`nivel nivel-${h.nivel}`}>{ETIQUETA[h.nivel]}</span>
                      </div>
                      {h.porque && <p className="porque">{h.porque}</p>}
                      {h.fuentes.length > 0 && (
                        <ul className="fuentes-dato">
                          {h.fuentes.map((f, j) => (
                            <li key={j}>
                              <div className="fuente-cabeza">
                                <span className="fuente-tipo">{f.tipo}</span>
                                {f.url ? (
                                  <a href={f.url} target="_blank" rel="noopener noreferrer">{f.titulo}<ExternalLink size={16} aria-label="(se abre en otra pestaña)" /></a>
                                ) : <strong>{f.titulo}</strong>}
                                {(f.detalle || f.ubicacion) && <span className="meta">{[f.detalle, f.ubicacion].filter(Boolean).join(" · ")}</span>}
                              </div>
                              {f.cita && <blockquote><Quote size={16} aria-hidden="true" />{f.cita}</blockquote>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {vista.respuestasNuevas > 0 && (
        <section className="aviso-respuestas" aria-live="polite">
          <p><strong>{vista.respuestasNuevas === 1 ? "Tienes 1 respuesta nueva" : `Tienes ${vista.respuestasNuevas} respuestas nuevas`}</strong> sobre el árbol. {investigando ? "Cuando termine esta búsqueda, seguimos con ellas." : "Cuando termines de revisar, seguimos buscando con ellas."}</p>
          {!investigando && (
            <button type="button" className="boton" onClick={() => responder({ accion: "buscar" })} aria-busy={enviando === "buscar"}>
              <RefreshCw size={20} aria-hidden="true" />Seguir buscando
            </button>
          )}
        </section>
      )}

      <div className="rejilla">
        <div className="columna">
          {vista.resumen && <NotaInvestigador texto={vista.resumen} />}

          {vista.hipotesis.length > 0 && (
            <section className="tarjeta">
              <h2><HelpCircle size={22} aria-hidden="true" className="icono-titulo" />Preguntas abiertas</h2>
              <p className="sub">Posibilidades que todavía no están probadas.</p>
              <ul className="lista-tarjetas">
                {vista.hipotesis.map((h, i) => (
                  <li key={i}>
                    <p>{h.descripcion}</p>
                    {h.confirmar && <p className="meta"><strong>Lo que lo confirmaría:</strong> {h.confirmar}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {vista.contradicciones.length > 0 && (
            <section className="tarjeta">
              <h2><Split size={22} aria-hidden="true" className="icono-titulo" />Datos que no coinciden</h2>
              <p className="sub">Las fuentes dicen cosas distintas. No elegimos una sin pruebas.</p>
              <ul className="lista-tarjetas">
                {vista.contradicciones.map((c, i) => (
                  <li key={i}><p>{c.descripcion}</p>{c.explicacion && <p className="meta">{c.explicacion}</p>}</li>
                ))}
              </ul>
            </section>
          )}

          {vista.pasos.length > 0 && (
            <section className="tarjeta">
              <h2>Próximos pasos</h2>
              {(Object.keys(PASO) as (keyof typeof PASO)[]).map((t) => {
                const lista = vista.pasos.filter((p) => p.tipo === t);
                if (!lista.length) return null;
                const Icono = PASO[t].icono;
                return (
                  <div key={t} className="grupo-pasos">
                    <h3><span className="icono-redondo"><Icono size={18} aria-hidden="true" /></span>{PASO[t].titulo}</h3>
                    <ul>
                      {lista.map((p, i) => (
                        <li key={i}>
                          <strong>{p.descripcion}</strong>
                          {p.detalle && <span className="meta">{p.detalle}</span>}
                          {p.enlaces.length > 0 && (
                            <span className="enlaces-paso">
                              {p.enlaces.map((e) => (
                                <a key={e.url} href={e.url} target="_blank" rel="noopener noreferrer">{e.texto}<ExternalLink size={16} aria-label="(se abre en otra pestaña)" /></a>
                              ))}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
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

          <section className="tarjeta" id="subir">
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
                  <textarea ref={notaDoc} id="nota-doc" name="nota" maxLength={2000} style={{ minHeight: 96 }} placeholder="Partida de bautizo de mi abuelo, FamilySearch" />
                </div>
                {errorSubida && <p className="alerta" role="alert" style={{ marginTop: 0 }}>{errorSubida}</p>}
                <div>
                  <button className="boton" type="submit" aria-busy={subiendo}>{subiendo ? "Subiendo…" : "Subir y seguir buscando"}</button>
                </div>
                {vista.documentos > 0 && <p className="meta">Documentos recibidos: {vista.documentos}</p>}
              </form>
            )}
          </section>

          {vista.fuentes.length > 0 && (
            <section className="tarjeta">
              <details className="desplegable">
                <summary>Fuentes consultadas ({vista.fuentes.length})</summary>
                <ul className="fuentes-lista">
                  {vista.fuentes.map((f, i) => (
                    <li key={i}>
                      <span className="fuente-tipo">{f.tipo}</span>
                      {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer">{f.titulo}<ExternalLink size={16} aria-label="(se abre en otra pestaña)" /></a> : <strong>{f.titulo}</strong>}
                      {f.detalle && <span className="meta">{f.detalle}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}

          {vista.limites.length > 0 && !investigando && (
            <section className="tarjeta">
              <details className="desplegable">
                <summary>Lo que no pudimos revisar</summary>
                <ul className="avances">{vista.limites.map((l, i) => <li key={i}>{l}</li>)}</ul>
              </details>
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
