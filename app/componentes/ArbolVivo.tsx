"use client";

import { useEffect, useMemo, useState } from "react";
import type { PersonaVista } from "@/src/web/vista";

/* El árbol que se arma mientras se investiga.
   Escritorio: generaciones de izquierda a derecha, con líneas cuyo trazo dice
   qué tan probado está cada vínculo. Celular: la misma genealogía, de arriba abajo,
   con rieles. Los huecos son antepasados que todavía buscamos. */

const PARENTESCO: Record<number, string> = {
  1: "Tú", 2: "Papá", 3: "Mamá",
  4: "Abuelo paterno", 5: "Abuela paterna", 6: "Abuelo materno", 7: "Abuela materna",
};
function parentesco(s: number): string {
  if (PARENTESCO[s]) return PARENTESCO[s]!;
  const g = Math.floor(Math.log2(s));
  const base = g === 3 ? "Bisabuel" : g === 4 ? "Tatarabuel" : "Antepasad";
  return `${base}${s % 2 === 0 ? "o" : "a"}`;
}

export const NIVEL_TEXTO: Record<string, string> = {
  CONFIRMADO: "Confirmado",
  MUY_PROBABLE: "Muy probable",
  POSIBLE: "Posible",
  NO_VERIFICADO: "Por verificar",
  CONTRADICHO: "Contradicho",
};

interface Casilla {
  sosa: number;
  generacion: number;
  persona?: PersonaVista;
  y: number; // centro, en filas
}

/** Ubica cada casilla: las hojas ocupan una fila; cada hijo queda al medio de sus padres. */
function ubicar(porSosa: Map<number, PersonaVista>, maxGenHueco: number): { casillas: Casilla[]; filas: number; generaciones: number } {
  const casillas: Casilla[] = [];
  let fila = 0;
  const visitar = (s: number, g: number): number => {
    const persona = porSosa.get(s);
    const padres: number[] = [];
    for (const ps of [2 * s, 2 * s + 1]) {
      const hay = porSosa.has(ps) || [...porSosa.keys()].some((k) => k > ps && Math.floor(k / 2 ** (Math.floor(Math.log2(k)) - Math.floor(Math.log2(ps)))) === ps);
      if (hay || (persona && g < maxGenHueco)) padres.push(ps);
    }
    let y: number;
    if (persona && padres.length) {
      const ys = padres.map((ps) => visitar(ps, g + 1));
      y = (Math.min(...ys) + Math.max(...ys)) / 2;
    } else {
      y = fila + 0.5;
      fila += 1;
    }
    casillas.push({ sosa: s, generacion: g, persona, y });
    return y;
  };
  if (porSosa.has(1)) visitar(1, 0);
  const generaciones = Math.max(0, ...casillas.map((c) => c.generacion)) + 1;
  return { casillas, filas: fila, generaciones };
}

function trazo(nivel?: string): string {
  return nivel ? `vinculo-${nivel}` : "vinculo-hueco";
}

function useEsAncho(): boolean {
  const [ancho, setAncho] = useState(true);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 768px)");
    const f = () => setAncho(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return ancho;
}

function Nodo({ c, investigando, elegido, onElegir }: { c: Casilla; investigando: boolean; elegido: boolean; onElegir: (id: string) => void }) {
  const p = c.persona;
  if (!p) {
    return (
      <div className="nodo hueco">
        <span className="nodo-rol">{parentesco(c.sosa)}</span>
        <span className="nodo-nombre">{investigando ? "Buscando…" : "Aún sin encontrar"}</span>
      </div>
    );
  }
  const datos = p.viva ? (c.sosa === 1 ? "" : "Vive") : [p.anios, p.lugar].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      className={`nodo rama-${p.rama}${elegido ? " elegido" : ""}${p.respuesta?.valor === "no" ? " negado" : ""}`}
      aria-pressed={elegido}
      onClick={() => onElegir(p.id)}
      disabled={p.viva}
    >
      <span className="nodo-iniciales" aria-hidden="true">{p.iniciales || "?"}</span>
      <span className="nodo-texto">
        <span className="nodo-rol">{parentesco(c.sosa)}</span>
        <span className="nodo-nombre">{p.nombre}</span>
        {datos && <span className="nodo-datos">{datos}</span>}
        {p.nivelVinculo && <span className={`nodo-nivel tono-${p.nivelVinculo}`}>{NIVEL_TEXTO[p.nivelVinculo]}</span>}
        {p.respuesta && <span className="nodo-familia">{p.respuesta.valor === "si" ? "Lo confirmas tú" : "Dijiste que no"}</span>}
      </span>
    </button>
  );
}

export default function ArbolVivo({ personas, investigando, elegido, onElegir }: {
  personas: PersonaVista[];
  investigando: boolean;
  elegido?: string;
  onElegir: (id: string) => void;
}) {
  const ancho = useEsAncho();
  const { casillas, filas, generaciones } = useMemo(() => {
    const porSosa = new Map<number, PersonaVista>();
    for (const p of personas) if (p.sosa && p.sosa < 32) porSosa.set(p.sosa, p);
    return ubicar(porSosa, 3);
  }, [personas]);

  if (!casillas.length) return null;

  if (!ancho) {
    // Celular: de ti hacia atrás, cada rama con su riel.
    const orden = [...casillas].sort((a, b) => {
      // recorrido en profundidad por número de Sosa: 1, 2, 4, 8, 9, 5, … 3, 6, …
      const camino = (s: number) => s.toString(2).slice(1).split("").map(Number);
      const ca = camino(a.sosa), cb = camino(b.sosa);
      for (let i = 0; i < Math.min(ca.length, cb.length); i++) if (ca[i] !== cb[i]) return ca[i]! - cb[i]!;
      return ca.length - cb.length;
    });
    return (
      <ol className="arbol-movil">
        {orden.map((c) => (
          <li key={c.sosa} className={`rama-g${Math.min(c.generacion, 4)} ${trazo(c.persona?.nivelVinculo ?? (c.persona ? undefined : ""))}`}
            style={{ marginLeft: Math.min(c.generacion, 4) * 18 }}>
            <Nodo c={c} investigando={investigando} elegido={c.persona?.id === elegido} onElegir={onElegir} />
          </li>
        ))}
      </ol>
    );
  }

  const COL = 240, NODO_W = 206, FILA = 104;
  const W = (generaciones - 1) * COL + NODO_W;
  const H = Math.max(1, filas) * FILA;
  const pos = new Map(casillas.map((c) => [c.sosa, { x: c.generacion * COL, y: c.y * FILA }]));

  return (
    <div className="arbol-lienzo" style={{ width: W, height: H }}>
      <svg width={W} height={H} aria-hidden="true" className="arbol-lineas">
        {casillas.filter((c) => c.sosa > 1).map((c) => {
          const hijo = pos.get(Math.floor(c.sosa / 2))!;
          const yo = pos.get(c.sosa)!;
          const x1 = hijo.x + NODO_W, x2 = yo.x, xm = (x1 + x2) / 2;
          return (
            <path key={c.sosa} className={trazo(c.persona ? c.persona.nivelVinculo : undefined)}
              d={`M${x1} ${hijo.y} C${xm} ${hijo.y}, ${xm} ${yo.y}, ${x2} ${yo.y}`} fill="none" />
          );
        })}
      </svg>
      {casillas.map((c) => {
        const p = pos.get(c.sosa)!;
        return (
          <div key={c.sosa} className="arbol-celda" style={{ left: p.x, top: p.y, width: NODO_W }}>
            <Nodo c={c} investigando={investigando} elegido={c.persona?.id === elegido} onElegir={onElegir} />
          </div>
        );
      })}
    </div>
  );
}
