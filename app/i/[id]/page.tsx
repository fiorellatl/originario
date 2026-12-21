import Seguimiento from "../../componentes/Seguimiento";

export default async function Pagina({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Seguimiento id={id} familySearchDisponible={!!process.env.FAMILYSEARCH_APP_KEY} />;
}
