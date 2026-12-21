import type { Metadata, Viewport } from "next";
import { Nunito, Nunito_Sans } from "next/font/google";
import "./globals.css";

const titulo = Nunito({ subsets: ["latin"], weight: ["700", "800"], variable: "--fuente-titulo" });
const texto = Nunito_Sans({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--fuente-texto" });

export const metadata: Metadata = {
  title: "Originario · Descubre de dónde viene tu familia",
  description: "Una investigación genealógica con fuentes: cada dato con su documento y su nivel de confianza.",
};

export const viewport: Viewport = { themeColor: "#fff8f0", width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${titulo.variable} ${texto.variable}`}>
      <body>
        <header className="barra">
          <div className="barra-interior">
            <a href="/" className="marca">
              <span className="marca-sol" aria-hidden="true" />
              Originario
            </a>
          </div>
        </header>
        <main>{children}</main>
        <footer className="pie">
          Cada dato lleva su fuente. Los árboles de otras personas y los recuerdos familiares se usan como pistas, nunca como prueba.
        </footer>
      </body>
    </html>
  );
}
