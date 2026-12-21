import { ArrowRight } from "lucide-react";
import Formas from "./componentes/Formas";

// Portada (página de marketing: hero → cómo funciona → promesas).
export default function Inicio() {
  return (
    <section className="portada">
      <Formas />
      <div className="portada-texto">
        <h1>Descubre de dónde viene tu familia</h1>
        <p>Cuéntanos lo que sabes de tus padres y abuelos. Buscamos en archivos y registros públicos, y te devolvemos un árbol y un dossier para regalar, con cada dato respaldado por su fuente.</p>
        <div className="acciones">
          <a className="boton" href="/empezar">
            Empezar
            <ArrowRight size={20} aria-hidden="true" />
          </a>
          <p className="nota">Toma unos 5 minutos. Lo que no sepas, lo dejas en blanco.</p>
        </div>
      </div>

      <ol className="pasos">
        <li>
          <span className="num">1</span>
          <h2>Nos cuentas</h2>
          <p>Nombres, años y lugares aproximados. Un recuerdo familiar también ayuda.</p>
        </li>
        <li>
          <span className="num">2</span>
          <h2>Buscamos con calma</h2>
          <p>Revisamos fuentes abiertas de Perú y de otros países. Puedes cerrar la página y volver después.</p>
        </li>
        <li>
          <span className="num">3</span>
          <h2>Seguimos juntos</h2>
          <p>Te dejamos búsquedas listas para FamilySearch. Si encuentras un acta, la subes y seguimos.</p>
        </li>
      </ol>

      <div className="promesa">
        <div>
          <h3>Nada inventado</h3>
          <p>Cada vínculo dice qué tan probado está. Lo que no tiene documento aparece como pista.</p>
        </div>
        <div>
          <h3>Tu familia viva, protegida</h3>
          <p>De las personas vivas solo usamos el nombre. No las investigamos ni las publicamos.</p>
        </div>
        <div>
          <h3>Gratis por ahora</h3>
          <p>Estamos en prueba. Solo te pedimos un código de acceso.</p>
        </div>
      </div>
    </section>
  );
}
