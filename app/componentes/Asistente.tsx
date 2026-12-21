"use client";

import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

/* Formulario por pasos (Pattern 3 — Form).
   - Validación al salir del campo; el error se limpia al volver a escribir.
   - El botón para avanzar nunca se desactiva: si falta algo, lleva al primer error.
   - El borrador se guarda solo en este navegador (nunca el código de acceso). */

type Viva = "si" | "no" | "no_se";
interface Persona {
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  viva: Viva;
  anioNacimiento: string;
  lugarNacimiento: string;
  anioDefuncion: string;
}
type Rol = "padre" | "madre" | "abuelo_paterno" | "abuela_paterna" | "abuelo_materno" | "abuela_materna";
interface Borrador {
  tu: { nombres: string; apellidoPaterno: string; apellidoMaterno: string; lugarNacimiento: string };
  parientes: Record<Rol, Persona>;
  /** Parientes en los que la persona escribió algo (los apellidos sugeridos solos no cuentan). */
  tocados: Rol[];
  abiertos: Rol[];
  recuerdos: string;
  consentimientoVivos: boolean;
  consentimientoMetodo: boolean;
  paso: number;
}

const ROLES: Rol[] = ["padre", "madre", "abuelo_paterno", "abuela_paterna", "abuelo_materno", "abuela_materna"];
const TITULO: Record<Rol, { nombre: string; detalle?: string }> = {
  padre: { nombre: "Tu papá" },
  madre: { nombre: "Tu mamá" },
  abuelo_paterno: { nombre: "Abuelo paterno", detalle: "El papá de tu papá" },
  abuela_paterna: { nombre: "Abuela paterna", detalle: "La mamá de tu papá" },
  abuelo_materno: { nombre: "Abuelo materno", detalle: "El papá de tu mamá" },
  abuela_materna: { nombre: "Abuela materna", detalle: "La mamá de tu mamá" },
};
const PASOS = ["Tú", "Tus papás", "Tus abuelos", "Recuerdos", "Antes de empezar"];
const CLAVE = "originario:borrador:v1";

const vacia = (): Persona => ({ nombres: "", apellidoPaterno: "", apellidoMaterno: "", viva: "no_se", anioNacimiento: "", lugarNacimiento: "", anioDefuncion: "" });
const inicial = (): Borrador => ({
  tu: { nombres: "", apellidoPaterno: "", apellidoMaterno: "", lugarNacimiento: "" },
  parientes: Object.fromEntries(ROLES.map((r) => [r, vacia()])) as Record<Rol, Persona>,
  tocados: [],
  abiertos: [],
  recuerdos: "",
  consentimientoVivos: false,
  consentimientoMetodo: false,
  paso: 0,
});

/** De qué apellido sale el primer apellido de cada pariente (sugerencia visible y editable). */
function apellidoSugerido(b: Borrador, rol: Rol): string {
  switch (rol) {
    case "padre": return b.tu.apellidoPaterno;
    case "madre": return b.tu.apellidoMaterno;
    case "abuelo_paterno": return b.parientes.padre.apellidoPaterno;
    case "abuela_paterna": return b.parientes.padre.apellidoMaterno;
    case "abuelo_materno": return b.parientes.madre.apellidoPaterno;
    case "abuela_materna": return b.parientes.madre.apellidoMaterno;
  }
}

const ANIO_ACTUAL = new Date().getFullYear();
function errorAnio(v: string): string | undefined {
  const t = v.trim();
  if (!t) return undefined;
  const a = Number(t.match(/\d{4}/)?.[0]);
  if (!a || a < 1500 || a > ANIO_ACTUAL) return "Escribe un año como 1928, o aproximado como c. 1928.";
  return undefined;
}

export default function Asistente({ pideCodigo }: { pideCodigo: boolean }) {
  const router = useRouter();
  const [b, setB] = useState<Borrador>(inicial);
  const [restaurado, setRestaurado] = useState<string>();
  const [listo, setListo] = useState(false);
  const [errores, setErrores] = useState<Record<string, string | undefined>>({});
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [alerta, setAlerta] = useState<string>();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const primeraVez = useRef(true);

  // Recuperar el borrador.
  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as { datos: Borrador; t: number } | null;
      if (g?.datos?.tu) {
        setB({ ...inicial(), ...g.datos, parientes: { ...inicial().parientes, ...g.datos.parientes } });
        const min = Math.max(1, Math.round((Date.now() - g.t) / 60000));
        setRestaurado(min < 60 ? `hace ${min} min` : "antes");
      }
    } catch { /* borrador dañado: se ignora */ }
    setListo(true);
  }, []);

  // Guardar el borrador (con una pequeña espera).
  useEffect(() => {
    if (!listo) return;
    const t = setTimeout(() => localStorage.setItem(CLAVE, JSON.stringify({ datos: b, t: Date.now() })), 600);
    return () => clearTimeout(t);
  }, [b, listo]);

  // Al cambiar de paso: arriba y foco en el título.
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return; }
    window.scrollTo({ top: 0, behavior: "smooth" });
    tituloRef.current?.focus({ preventScroll: true });
  }, [b.paso]);

  const cambiarTu = (k: keyof Borrador["tu"], v: string) => setB((x) => ({ ...x, tu: { ...x.tu, [k]: v } }));
  const cambiarPariente = (rol: Rol, k: keyof Persona, v: string) =>
    setB((x) => ({
      ...x,
      parientes: { ...x.parientes, [rol]: { ...x.parientes[rol], [k]: v } },
      tocados: x.tocados.includes(rol) ? x.tocados : [...x.tocados, rol],
    }));

  /** Al entrar a un pariente, sugerimos su primer apellido si aún está vacío. */
  function sugerir(rol: Rol) {
    setB((x) => {
      const p = x.parientes[rol];
      const s = apellidoSugerido(x, rol);
      if (p.apellidoPaterno || !s) return x;
      return { ...x, parientes: { ...x.parientes, [rol]: { ...p, apellidoPaterno: s } } };
    });
  }

  function validarCampo(clave: string, valor: string | boolean): string | undefined {
    if (clave === "tu.nombres" && !String(valor).trim()) return "Escribe tu nombre.";
    if (clave === "tu.apellidoPaterno" && !String(valor).trim()) return "Escribe tu primer apellido.";
    if (/\.anio/.test(clave)) return errorAnio(String(valor));
    if (clave === "consentimientoVivos" && !valor) return "Marca esta casilla para continuar.";
    if (clave === "consentimientoMetodo" && !valor) return "Marca esta casilla para continuar.";
    if (clave === "codigo" && pideCodigo && !String(valor).trim()) return "Escribe el código que te compartieron.";
    return undefined;
  }

  const alSalir = (clave: string, valor: string | boolean) => {
    setErrores((e) => ({ ...e, [clave]: validarCampo(clave, valor) }));
  };
  const alEscribir = (clave: string) => {
    if (errores[clave]) setErrores((e) => ({ ...e, [clave]: undefined }));
  };

  function camposDelPaso(p: number): [string, string | boolean][] {
    if (p === 0) return [["tu.nombres", b.tu.nombres], ["tu.apellidoPaterno", b.tu.apellidoPaterno]];
    if (p === 1 || p === 2) {
      const roles = p === 1 ? ROLES.slice(0, 2) : ROLES.slice(2);
      return roles.flatMap((r) => {
        const p = b.parientes[r];
        const c: [string, string][] = [[`${r}.anioNacimiento`, p.anioNacimiento]];
        if (p.viva === "no") c.push([`${r}.anioDefuncion`, p.anioDefuncion]);
        return c;
      });
    }
    if (p === 4) return [["consentimientoVivos", b.consentimientoVivos], ["consentimientoMetodo", b.consentimientoMetodo], ["codigo", codigo]];
    return [];
  }

  /** Valida el paso; si falla, muestra los errores y lleva al primero. */
  function pasoValido(p: number): boolean {
    const nuevos: Record<string, string | undefined> = {};
    let primero: string | undefined;
    for (const [k, v] of camposDelPaso(p)) {
      const e = validarCampo(k, v);
      nuevos[k] = e;
      if (e && !primero) primero = k;
    }
    setErrores((x) => ({ ...x, ...nuevos }));
    if (primero) {
      const rol = primero.split(".")[0] as Rol;
      if (ROLES.includes(rol) && !b.abiertos.includes(rol)) setB((x) => ({ ...x, abiertos: [...x.abiertos, rol] }));
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-campo="${primero}"]`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        el?.focus({ preventScroll: true });
      });
      return false;
    }
    return true;
  }

  const ir = (p: number) => setB((x) => ({ ...x, paso: Math.max(0, Math.min(PASOS.length - 1, p)) }));

  function siguiente() {
    if (!pasoValido(b.paso)) return;
    const prox = b.paso + 1;
    if (prox === 1) { sugerir("padre"); sugerir("madre"); }
    ir(prox);
  }

  function descartar() {
    localStorage.removeItem(CLAVE);
    setB(inicial());
    setErrores({});
    setRestaurado(undefined);
  }

  /** Solo enviamos parientes en los que se escribió algo o que tienen nombre. */
  function parientesAEnviar() {
    return Object.fromEntries(
      ROLES.map((r) => {
        const p = b.parientes[r];
        const cuenta = b.tocados.includes(r) || p.nombres.trim();
        return [r, cuenta ? { ...p, anioDefuncion: p.viva === "no" ? p.anioDefuncion : "" } : vacia()];
      }),
    );
  }

  async function enviar() {
    if (!pasoValido(4)) return;
    setAlerta(undefined);
    setEnviando(true);
    try {
      const r = await fetch("/api/investigaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tu: b.tu,
          parientes: parientesAEnviar(),
          recuerdos: b.recuerdos,
          consentimientoVivos: b.consentimientoVivos,
          consentimientoMetodo: b.consentimientoMetodo,
          codigoAcceso: codigo,
        }),
      });
      const j = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      if (r.status === 403) {
        setErrores((e) => ({ ...e, codigo: "Ese código no es el correcto. Revísalo con quien te compartió el enlace." }));
        document.querySelector<HTMLElement>('[data-campo="codigo"]')?.focus();
        setEnviando(false);
        return;
      }
      if (!r.ok || !j.id) throw new Error(j.error ?? "No pudimos empezar. Inténtalo de nuevo en un momento.");
      localStorage.removeItem(CLAVE);
      router.push(`/i/${j.id}`);
    } catch (err) {
      setAlerta(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  const nombresEnviados = [
    [b.tu.nombres, b.tu.apellidoPaterno].filter(Boolean).join(" "),
    ...ROLES.filter((r) => b.tocados.includes(r) || b.parientes[r].nombres.trim()).map((r) => {
      const p = b.parientes[r];
      return [p.nombres, p.apellidoPaterno].filter(Boolean).join(" ") || TITULO[r].nombre;
    }),
  ].filter(Boolean);

  const ultimo = b.paso === PASOS.length - 1;

  return (
    <div className="asistente">
      <div className="progreso">
        <p className="progreso-texto" aria-live="polite">Paso {b.paso + 1} de {PASOS.length} · {PASOS[b.paso]}</p>
        <div className="progreso-barra" aria-hidden="true">
          {PASOS.map((p, i) => <span key={p} className={i <= b.paso ? "hecho" : ""} />)}
        </div>
      </div>

      {restaurado && (
        <div className="aviso-borrador" role="status">
          <span>Recuperamos lo que habías escrito {restaurado}.</span>
          <button type="button" className="boton texto" onClick={descartar}>Empezar de cero</button>
        </div>
      )}

      <form
        className="paso"
        noValidate
        onSubmit={(e) => { e.preventDefault(); if (ultimo) void enviar(); else siguiente(); }}
      >
        {b.paso === 0 && (
          <>
            <h1 ref={tituloRef} tabIndex={-1}>Empecemos por ti</h1>
            <p className="intro">Tus datos no se investigan ni se publican. Solo nos dicen dónde empieza tu árbol.</p>
            <div className="tarjeta">
              <div className="campos" style={{ marginTop: 0 }}>
                <Campo id="tu.nombres" etiqueta="Nombres" valor={b.tu.nombres} autoComplete="given-name" error={errores["tu.nombres"]}
                  alCambiar={(v) => { cambiarTu("nombres", v); alEscribir("tu.nombres"); }} alSalir={(v) => alSalir("tu.nombres", v)} />
                <Campo id="tu.apellidoPaterno" etiqueta="Primer apellido" valor={b.tu.apellidoPaterno} autoComplete="family-name" error={errores["tu.apellidoPaterno"]}
                  alCambiar={(v) => { cambiarTu("apellidoPaterno", v); alEscribir("tu.apellidoPaterno"); }} alSalir={(v) => alSalir("tu.apellidoPaterno", v)} />
                <Campo id="tu.apellidoMaterno" etiqueta="Segundo apellido" opcional valor={b.tu.apellidoMaterno}
                  alCambiar={(v) => cambiarTu("apellidoMaterno", v)} />
                <Campo id="tu.lugarNacimiento" etiqueta="Dónde naciste" opcional valor={b.tu.lugarNacimiento} placeholder="Lima, Perú"
                  alCambiar={(v) => cambiarTu("lugarNacimiento", v)} />
              </div>
            </div>
          </>
        )}

        {b.paso === 1 && (
          <>
            <h1 ref={tituloRef} tabIndex={-1}>Tus papás</h1>
            <p className="intro">Completa lo que sepas. Un año aproximado o una ciudad ya ayudan mucho.</p>
            {(["padre", "madre"] as const).map((r) => (
              <div className="tarjeta" key={r}>
                <h2>{TITULO[r].nombre}</h2>
                <CamposPersona rol={r} p={b.parientes[r]} errores={errores} alCambiar={cambiarPariente} alSalir={alSalir} alEscribir={alEscribir} />
              </div>
            ))}
          </>
        )}

        {b.paso === 2 && (
          <>
            <h1 ref={tituloRef} tabIndex={-1}>Tus abuelos</h1>
            <p className="intro">Abre solo a quienes conozcas. Si no sabes nada de alguien, no pasa nada: eso es justo lo que vamos a buscar.</p>
            {ROLES.slice(2).map((r) => {
              const abierto = b.abiertos.includes(r);
              const p = b.parientes[r];
              const resumen = [p.nombres, p.apellidoPaterno].filter(Boolean).join(" ");
              return (
                <div className="tarjeta" key={r}>
                  <button
                    type="button"
                    className="abrir"
                    aria-expanded={abierto}
                    aria-controls={`panel-${r}`}
                    onClick={() => {
                      if (!abierto) sugerir(r);
                      setB((x) => ({ ...x, abiertos: abierto ? x.abiertos.filter((y) => y !== r) : [...x.abiertos, r] }));
                    }}
                  >
                    <span>
                      {TITULO[r].nombre}
                      <small>{b.tocados.includes(r) && resumen ? resumen : TITULO[r].detalle}</small>
                    </span>
                    <span className="icono-abrir" aria-hidden="true"><Plus size={22} /></span>
                  </button>
                  <div id={`panel-${r}`} hidden={!abierto}>
                    <CamposPersona rol={r} p={p} errores={errores} alCambiar={cambiarPariente} alSalir={alSalir} alEscribir={alEscribir} />
                  </div>
                </div>
              );
            })}
          </>
        )}

        {b.paso === 3 && (
          <>
            <h1 ref={tituloRef} tabIndex={-1}>Lo que se cuenta en la familia</h1>
            <p className="intro">Historias, un apellido que antes se escribía distinto, un pariente conocido, de dónde llegaron los bisabuelos. Lo usamos como pista, no como prueba.</p>
            <div className="tarjeta">
              <div className="campo">
                <label htmlFor="recuerdos">Recuerdos <span className="opcional">(opcional)</span></label>
                <textarea id="recuerdos" maxLength={3000} value={b.recuerdos} onChange={(e) => setB((x) => ({ ...x, recuerdos: e.target.value }))}
                  aria-describedby="recuerdos-ayuda" />
                <p id="recuerdos-ayuda" className="ayuda">Por ejemplo: «Mi bisabuelo llegó de Italia a Chiclayo y escribía su apellido con una sola s».</p>
              </div>
            </div>
          </>
        )}

        {b.paso === 4 && (
          <>
            <h1 ref={tituloRef} tabIndex={-1}>Antes de empezar</h1>
            <p className="intro">Vamos a buscar a partir de {nombresEnviados.length === 1 ? "esta persona" : `estas ${nombresEnviados.length} personas`}:</p>
            <ul className="resumen-envio">{nombresEnviados.map((n, i) => <li key={i}>{n}</li>)}</ul>

            <div style={{ marginTop: 24 }}>
              <Consentimiento id="consentimientoVivos" marcado={b.consentimientoVivos} error={errores.consentimientoVivos}
                alCambiar={(v) => { setB((x) => ({ ...x, consentimientoVivos: v })); setErrores((e) => ({ ...e, consentimientoVivos: undefined })); }}>
                Tengo permiso para compartir los datos de los familiares vivos que escribí. De ellos solo usamos el nombre: no se investigan ni aparecen en el dossier.
              </Consentimiento>
              <Consentimiento id="consentimientoMetodo" marcado={b.consentimientoMetodo} error={errores.consentimientoMetodo}
                alCambiar={(v) => { setB((x) => ({ ...x, consentimientoMetodo: v })); setErrores((e) => ({ ...e, consentimientoMetodo: undefined })); }}>
                Entiendo que es una investigación automática: lo que no esté probado por documentos aparecerá como pista, no como hecho.
              </Consentimiento>
            </div>

            {pideCodigo && (
              <div className="tarjeta" style={{ marginTop: 16 }}>
                <div className="campos" style={{ marginTop: 0 }}>
                  <Campo id="codigo" etiqueta="Código de acceso" valor={codigo} autoComplete="off" error={errores.codigo}
                    ayuda="Estamos en prueba. Pide el código a quien te compartió el enlace."
                    alCambiar={(v) => { setCodigo(v); alEscribir("codigo"); }} alSalir={(v) => alSalir("codigo", v)} />
                </div>
              </div>
            )}
            {alerta && <p className="alerta" role="alert">{alerta}</p>}
          </>
        )}

        <div className="acciones-paso">
          {b.paso > 0 && (
            <button type="button" className="boton secundario" onClick={() => ir(b.paso - 1)}>
              <ArrowLeft size={20} aria-hidden="true" />
              <span>Atrás</span>
            </button>
          )}
          <button type="submit" className="boton" aria-busy={enviando}>
            {ultimo ? (enviando ? "Empezando…" : "Empezar a buscar") : "Continuar"}
            {!ultimo && <ArrowRight size={20} aria-hidden="true" />}
          </button>
        </div>
      </form>
    </div>
  );
}

function Campo(props: {
  id: string;
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  alSalir?: (v: string) => void;
  error?: string;
  ayuda?: string;
  placeholder?: string;
  opcional?: boolean;
  autoComplete?: string;
  inputMode?: "numeric" | "text";
}) {
  const idAyuda = `${props.id}-ayuda`;
  return (
    <div className="campo">
      <label htmlFor={props.id}>
        {props.etiqueta} {props.opcional && <span className="opcional">(opcional)</span>}
      </label>
      <input
        id={props.id}
        data-campo={props.id}
        type="text"
        value={props.valor}
        placeholder={props.placeholder}
        autoComplete={props.autoComplete}
        inputMode={props.inputMode}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={props.error || props.ayuda ? idAyuda : undefined}
        onChange={(e) => props.alCambiar(e.target.value)}
        onBlur={(e) => props.alSalir?.(e.target.value)}
      />
      {props.error ? (
        <p id={idAyuda} className="error-campo">{props.error}</p>
      ) : (
        props.ayuda && <p id={idAyuda} className="ayuda">{props.ayuda}</p>
      )}
    </div>
  );
}

function CamposPersona({ rol, p, errores, alCambiar, alSalir, alEscribir }: {
  rol: Rol;
  p: Persona;
  errores: Record<string, string | undefined>;
  alCambiar: (rol: Rol, k: keyof Persona, v: string) => void;
  alSalir: (clave: string, v: string) => void;
  alEscribir: (clave: string) => void;
}) {
  const grupo = useId();
  const campo = (k: keyof Persona) => `${rol}.${k}`;
  return (
    <div className="campos">
      <Campo id={campo("nombres")} etiqueta="Nombres" valor={p.nombres} alCambiar={(v) => alCambiar(rol, "nombres", v)} />
      <Campo id={campo("apellidoPaterno")} etiqueta="Primer apellido" valor={p.apellidoPaterno} alCambiar={(v) => alCambiar(rol, "apellidoPaterno", v)} />
      <Campo id={campo("apellidoMaterno")} etiqueta="Segundo apellido" opcional valor={p.apellidoMaterno} alCambiar={(v) => alCambiar(rol, "apellidoMaterno", v)} />
      <fieldset className="opciones ancho" aria-describedby={`${grupo}-vive`}>
        <legend>¿Vive?</legend>
        {([["si", "Sí"], ["no", "Falleció"], ["no_se", "No sé"]] as const).map(([v, t]) => (
          <label key={v}>
            <input type="radio" name={`${rol}-viva`} value={v} checked={p.viva === v} onChange={() => alCambiar(rol, "viva", v)} />
            <span>{t}</span>
          </label>
        ))}
        <p id={`${grupo}-vive`} className="ayuda" style={{ flexBasis: "100%" }}>
          {p.viva === "si" ? "De las personas vivas solo usamos el nombre." : "Así sabemos qué registros buscar."}
        </p>
      </fieldset>
      <Campo id={campo("anioNacimiento")} etiqueta="Año de nacimiento" opcional valor={p.anioNacimiento} placeholder="c. 1928"
        error={errores[campo("anioNacimiento")]} ayuda="Si no sabes el exacto, uno aproximado sirve."
        alCambiar={(v) => { alCambiar(rol, "anioNacimiento", v); alEscribir(campo("anioNacimiento")); }} alSalir={(v) => alSalir(campo("anioNacimiento"), v)} />
      <Campo id={campo("lugarNacimiento")} etiqueta="Lugar de nacimiento" opcional valor={p.lugarNacimiento} placeholder="Chiclayo, Lambayeque, Perú"
        alCambiar={(v) => alCambiar(rol, "lugarNacimiento", v)} />
      {p.viva === "no" && (
        <Campo id={campo("anioDefuncion")} etiqueta="Año en que falleció" opcional valor={p.anioDefuncion} placeholder="2007"
          error={errores[campo("anioDefuncion")]}
          alCambiar={(v) => { alCambiar(rol, "anioDefuncion", v); alEscribir(campo("anioDefuncion")); }} alSalir={(v) => alSalir(campo("anioDefuncion"), v)} />
      )}
    </div>
  );
}

function Consentimiento({ id, marcado, error, alCambiar, children }: {
  id: string;
  marcado: boolean;
  error?: string;
  alCambiar: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <label className={`consentimiento ${error ? "con-error" : ""}`} htmlFor={id}>
        <input id={id} data-campo={id} type="checkbox" checked={marcado} onChange={(e) => alCambiar(e.target.checked)}
          aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
        <span>{children}</span>
      </label>
      {error && <p id={`${id}-error`} className="error-campo" style={{ color: "var(--error)", fontWeight: 600, fontSize: 14, margin: "6px 4px 0" }}>{error}</p>}
    </>
  );
}
