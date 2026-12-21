import type { Metadata } from "next";
import { Cormorant_Garamond, Source_Sans_3 } from "next/font/google";
import "./globals.css";

const serif = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600"], variable: "--fuente-serif" });
const sans = Source_Sans_3({ subsets: ["latin"], weight: ["400", "600"], variable: "--fuente-sans" });

export const metadata: Metadata = {
  title: "Originario · Descubre de dónde viene tu familia",
  description: "Una investigación genealógica con fuentes: cada dato con su documento y su nivel de confianza.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <header className="barra">
          <a href="/" className="marca">Originario</a>
        </header>
        <main>{children}</main>
        <footer className="pie">
          Cada dato lleva su fuente. Los árboles de otras personas y los recuerdos familiares se usan como pistas, nunca como prueba.
        </footer>
      </body>
    </html>
  );
}
