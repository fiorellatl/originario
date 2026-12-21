import { Fragment, type ReactNode } from "react";

/* El resumen del investigador, como texto leíble: negritas, listas y párrafos.
   Sin HTML crudo: cada pieza se arma como elemento de React. */

function enLinea(t: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((parte, i) =>
    parte.startsWith("**") && parte.endsWith("**") ? <strong key={i}>{parte.slice(2, -2)}</strong> : <Fragment key={i}>{parte.replace(/[*_`]/g, "")}</Fragment>,
  );
}

export default function NotaInvestigador({ texto }: { texto: string }) {
  const bloques: ReactNode[] = [];
  let lista: string[] = [];
  const cerrarLista = () => {
    if (lista.length) bloques.push(<ul key={bloques.length}>{lista.map((l, i) => <li key={i}>{enLinea(l)}</li>)}</ul>);
    lista = [];
  };
  for (const cruda of texto.split(/\n+/)) {
    const linea = cruda.trim();
    if (!linea || /^[-*_]{3,}$/.test(linea) || /^\|/.test(linea)) continue;
    const item = linea.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (item) { lista.push(item[1]!); continue; }
    cerrarLista();
    const titulo = linea.match(/^#{1,6}\s+(.*)$/);
    if (titulo) bloques.push(<h3 key={bloques.length}>{enLinea(titulo[1]!)}</h3>);
    else bloques.push(<p key={bloques.length}>{enLinea(linea)}</p>);
  }
  cerrarLista();
  return (
    <section className="tarjeta nota">
      <h2>En pocas palabras</h2>
      <div className="nota-cuerpo">{bloques}</div>
    </section>
  );
}
