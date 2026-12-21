import Formulario from "./componentes/Formulario";

export const dynamic = "force-dynamic";

export default function Inicio() {
  return (
    <>
      <section className="portada">
        <h1>Descubre de dónde viene tu familia</h1>
        <p>Cuéntanos lo que sabes de tus padres y abuelos. Un investigador automático busca en archivos y registros públicos, y te devuelve un árbol y un dossier para regalar, con cada dato respaldado por su fuente.</p>
      </section>
      <div className="pasos">
        <div><strong>1. Cuéntanos</strong>Nombres, años y lugares aproximados. Lo que no sepas, déjalo en blanco.</div>
        <div><strong>2. Investigamos</strong>Unos minutos buscando en fuentes abiertas de Perú y de otros países.</div>
        <div><strong>3. Ayúdanos a encontrar más</strong>Te damos búsquedas listas para FamilySearch; subes lo que encuentres y seguimos.</div>
      </div>
      <Formulario pideCodigo={Boolean(process.env.ORIGINARIO_CODIGO_ACCESO)} />
    </>
  );
}
