# Originario

Investigador genealógico con rigor documental. A partir de lo que una familia sabe, un agente con Claude busca en fuentes históricas, registra cada dato con su fuente y su nivel de evidencia, y arma un árbol que solo muestra lo que está respaldado.

Esta es la primera etapa: el núcleo del investigador, usable desde la terminal. La web pública y el dossier en PDF vienen después.

## Cómo funciona

- **El árbol se calcula, no se escribe.** El expediente guarda *afirmaciones* ("A es padre de B", "X nació en 1928 en Chiclayo"), cada una con sus citas. Solo las relaciones CONFIRMADO o MUY PROBABLE entran al árbol; el resto queda como pendiente o hipótesis.
- **Las reglas de evidencia están en el código** (`src/dominio/evidencia.ts`), así el agente no puede exagerar la certeza:
  - CONFIRMADO: documento original, su imagen o una copia certificada, con transcripción literal.
  - MUY PROBABLE: dos o más fuentes independientes que no sean árboles públicos ni testimonios.
  - POSIBLE: al menos una fuente.
  - NO VERIFICADO: testimonio o sin fuente.
  - CONTRADICHO: hay evidencia incompatible.
- **Nunca se fusionan homónimos por nombre.** Registrar a alguien con un nombre ya existente exige declarar que es otra persona y explicar por qué.
- **Auditor** (`src/dominio/auditor.ts`): detecta fechas incompatibles, cronologías imposibles, edades improbables, homónimos y progenitores en conflicto.
- **Privacidad:** las personas vivas (o sin dato y nacidas hace menos de 100 años) salen como "Privado" en el GEDCOM y el agente no las investiga en registros públicos.
- **Agente** (`src/agente/`): bucle propio sobre la API de Claude con búsqueda y lectura web, búsqueda en WikiTree (solo como pista) y herramientas que escriben en el expediente. Tiene un tope de gasto; al 80 % se le pide cerrar.

## Uso

Requiere Node 20 o superior y credenciales de la API de Claude (`ant auth login`, o la variable `ANTHROPIC_API_KEY`).

```bash
npm install
mkdir -p datos
cp ejemplos/familia-ejemplo.json datos/mi-familia.json   # editar con los datos reales
npm run investigar -- datos/mi-familia.json --presupuesto 5
npm run exportar -- datos/mi-familia.expediente.json
```

`datos/` está en `.gitignore`: los datos reales de una familia nunca se suben al repositorio.

La investigación guarda el expediente después de cada paso. Para continuar una investigación, se le pasa el expediente:

```bash
npm run investigar -- datos/mi-familia.expediente.json --presupuesto 3
```

Para pasarle información nueva de la familia o fotos y PDF de actas:

```bash
npm run investigar -- datos/mi-familia.expediente.json --nota-archivo datos/nota.txt --documento datos/acta-nacimiento.jpg
```

El agente transcribe cada documento, lo registra como fuente y, si es la imagen del original o una copia certificada, puede marcar como CONFIRMADO lo que el acta prueba.

## Web (MVP)

```
cp .env.example .env.local   # en Windows: copy .env.example .env.local
npm run web                  # http://localhost:3000
```

- **Formulario:** la persona escribe lo que sabe de sus padres y abuelos y acepta dos consentimientos: usar datos de vivos solo como punto de partida, y entender que lo no probado aparece como pista.
- **Investigación:** corre en segundo plano con tope de gasto (`ORIGINARIO_PRESUPUESTO_USD`) y un máximo de investigaciones simultáneas. La página `/i/<id>` muestra el avance y el árbol con el nivel de cada vínculo.
- **"Ayúdanos a encontrar más":** búsquedas de FamilySearch ya armadas para cada antepasado (se abren con la cuenta de la persona). Ahí mismo se suben capturas o PDF, y el agente las lee y sigue investigando.
- **Dossier:** `/api/investigaciones/<id>/dossier`.
- **FamilySearch:** con `FAMILYSEARCH_APP_KEY` aparece "Conectar mi cuenta de FamilySearch". Hay que registrar `<ORIGINARIO_URL>/api/familysearch/volver` como redirect URI.

En tu PC los datos se guardan en `datos/web/` (fuera del repositorio).

### En Netlify

`netlify.toml` ya trae la configuración. En Netlify, la investigación corre en una función de fondo (`netlify/functions/investigar-fondo.mts`, hasta 15 minutos) y los datos van a Netlify Blobs. Variables de entorno, con alcance *Functions*:

- `ANTHROPIC_API_KEY` (secreta)
- `ORIGINARIO_ALMACEN=blobs`
- `ORIGINARIO_MODELO`, `ORIGINARIO_PRESUPUESTO_USD`, `ORIGINARIO_MAX_ACTIVAS`
- `ORIGINARIO_CODIGO_ACCESO`: mientras sea una prueba, solo quien tenga el código puede empezar una investigación.

En Netlify cada envío de documentos pesa como máximo 4 MB.

## FamilySearch (API oficial)

Cada persona inicia sesión con **su propia cuenta**; nunca se piden ni guardan contraseñas.

1. Crea una cuenta de desarrollador en https://developers.familysearch.org ("Get Started") y registra la app para obtener la *app key* de beta.
2. Escribe a devsupport@familysearch.org con tu app key pidiendo registrar el redirect URI `http://127.0.0.1:5000/familysearch` (beta).
3. `npm run familysearch -- --app-key TU_APP_KEY` abre FamilySearch para iniciar sesión y guarda la sesión en `datos/.familysearch.json` (dura hasta 24 h).
4. `npm run investigar -- datos/mi-familia.expediente.json --familysearch`

El agente busca en el Family Tree (árbol colaborativo: solo pistas) y lista los registros históricos que FamilySearch relaciona con cada persona. De esos registros solo ve título, confianza y enlace, porque su contenido solo lo muestra FamilySearch: deja un pendiente para que la familia abra cada registro y traiga una captura (`--documento`). Para usar datos reales (producción), la app debe pasar el Compatible Solution Program de FamilySearch.

## Dossier para regalar

```
npm run dossier -- datos/mi-familia.expediente.json --dedicatoria "Para mamá"
```

Escribe `datos/mi-familia.dossier.html`. Ábrelo en Chrome o Edge y usa **Imprimir → Guardar como PDF** (activa "Gráficos de fondo").

- Las personas vivas aparecen solo con su nombre; con `--ocultar-vivos` ni eso.
- `--fuentes` lista las fuentes con su id; `--excluir-fuente <id>` (se puede repetir) deja una fuera, junto con los datos que solo se apoyan en ella. Las fuentes que el agente marcó como reservadas (trámites legales, asuntos delicados) nunca salen.
- Otras opciones: `--titulo`, `--subtitulo`, `--generaciones 4`, `--salida archivo.html`.
- Para ver un ejemplo: `npm run dossier -- ejemplos/familia-ejemplo.expediente.json`.

## Pruebas

```bash
npm test
npm run typecheck
```

## Estructura

| Ruta | Qué hay |
| --- | --- |
| `src/dominio/` | Modelo de datos, reglas de evidencia, auditor, árbol calculado, privacidad |
| `src/agente/` | Instrucciones, herramientas, bucle del investigador, costos, WikiTree |
| `src/export/gedcom.ts` | Exportación GEDCOM 5.5.1 con fuentes y calidad (QUAY) |
| `src/cli/` | Comandos `investigar` y `exportar` |
| `supabase/migrations/` | Esquema Postgres para la versión web |
| `ejemplos/` | Familia ficticia de ejemplo |
