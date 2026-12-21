-- Esquema inicial de Originario para Postgres (Supabase).
-- Refleja src/dominio/tipos.ts. El árbol no se guarda: se calcula desde `afirmacion`.
-- Las reglas de evidencia viven en el código (src/dominio/evidencia.ts) y en los
-- CHECK de aquí que no dependen de otras filas.

create type nivel_evidencia as enum ('CONFIRMADO', 'MUY_PROBABLE', 'POSIBLE', 'NO_VERIFICADO', 'CONTRADICHO');
create type categoria_fuente as enum (
  'registro_civil', 'parroquial', 'notarial', 'censo', 'migratorio', 'militar', 'judicial',
  'periodico', 'documento_familiar', 'bibliografia', 'arbol_publico', 'testimonio', 'otro'
);
create type formato_fuente as enum ('original', 'imagen_de_original', 'copia_certificada', 'transcripcion', 'indice', 'resumen', 'ficha_catalogo');
create type tipo_afirmacion as enum (
  'nacimiento', 'bautismo', 'matrimonio', 'defuncion', 'sepultura', 'residencia', 'ocupacion',
  'migracion', 'padre_de', 'madre_de', 'conyuge_de', 'otro'
);

create table investigacion (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  titulo text not null,
  raiz_id uuid,
  estado text not null default 'borrador' check (estado in ('borrador', 'investigando', 'terminada', 'detenida')),
  presupuesto_usd numeric(8, 2) not null default 5,
  gasto_usd numeric(10, 4) not null default 0,
  limites text[] not null default '{}',
  creada_en timestamptz not null default now()
);

create table persona (
  id uuid primary key default gen_random_uuid(),
  investigacion_id uuid not null references investigacion (id) on delete cascade,
  nombres text not null,
  apellido_paterno text not null,
  apellido_materno text,
  variantes text[] not null default '{}',
  sexo char(1) check (sexo in ('M', 'F')),
  viva boolean, -- null = no se sabe: se trata como viva
  notas text
);
alter table investigacion add constraint investigacion_raiz_fk foreign key (raiz_id) references persona (id) on delete set null;

create table fuente (
  id uuid primary key default gen_random_uuid(),
  investigacion_id uuid not null references investigacion (id) on delete cascade,
  titulo text not null,
  categoria categoria_fuente not null,
  formato formato_fuente not null,
  institucion text,
  archivo text,
  pais text,
  localidad text,
  fecha_documento text, -- formato GEDCOM
  fecha_consulta date not null default current_date,
  signatura text,
  url text,
  imagen_ruta text, -- copia digital en Supabase Storage, cuando exista
  observaciones text,
  reservada boolean not null default false -- no se publica en el dossier
);

create table afirmacion (
  id uuid primary key default gen_random_uuid(),
  investigacion_id uuid not null references investigacion (id) on delete cascade,
  tipo tipo_afirmacion not null,
  sujeto_id uuid not null references persona (id) on delete cascade,
  objeto_id uuid references persona (id) on delete cascade,
  fecha text, -- formato GEDCOM
  lugar text,
  valor text,
  nivel nivel_evidencia not null,
  razonamiento text not null default '',
  origen text not null check (origen in ('usuario', 'agente')),
  creada_en timestamptz not null default now(),
  check ((tipo in ('padre_de', 'madre_de', 'conyuge_de')) = (objeto_id is not null)),
  check (objeto_id is null or objeto_id <> sujeto_id)
);

create table cita (
  afirmacion_id uuid not null references afirmacion (id) on delete cascade,
  fuente_id uuid not null references fuente (id) on delete restrict,
  transcripcion text,
  traduccion text,
  ubicacion text,
  primary key (afirmacion_id, fuente_id)
);

create table hipotesis (
  id uuid primary key default gen_random_uuid(),
  investigacion_id uuid not null references investigacion (id) on delete cascade,
  descripcion text not null,
  personas_ids uuid[] not null default '{}',
  evidencia_para_confirmar text not null,
  evidencia_para_descartar text not null,
  estado text not null default 'abierta' check (estado in ('abierta', 'confirmada', 'descartada'))
);

create table contradiccion (
  id uuid primary key default gen_random_uuid(),
  investigacion_id uuid not null references investigacion (id) on delete cascade,
  afirmaciones_ids uuid[] not null check (cardinality(afirmaciones_ids) >= 2),
  descripcion text not null,
  explicacion_posible text
);

create table pendiente (
  id uuid primary key default gen_random_uuid(),
  investigacion_id uuid not null references investigacion (id) on delete cascade,
  tipo text not null check (tipo in ('busqueda_manual', 'consulta_archivo', 'entrevista', 'busqueda_agente')),
  descripcion text not null,
  detalle text,
  prioridad text not null check (prioridad in ('alta', 'media', 'baja')),
  hecho boolean not null default false
);

-- Registro de cada paso del agente, para auditar costos y decisiones.
create table tarea_agente (
  id bigint generated always as identity primary key,
  investigacion_id uuid not null references investigacion (id) on delete cascade,
  herramienta text,
  entrada jsonb,
  resultado text,
  error boolean not null default false,
  costo_usd numeric(10, 6) not null default 0,
  creada_en timestamptz not null default now()
);

create index on persona (investigacion_id);
create index on fuente (investigacion_id);
create index on afirmacion (investigacion_id, sujeto_id);
create index on afirmacion (objeto_id);

-- Seguridad: cada usuario ve solo sus investigaciones.
alter table investigacion enable row level security;
create policy "propias" on investigacion for all using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['persona', 'fuente', 'afirmacion', 'hipotesis', 'contradiccion', 'pendiente', 'tarea_agente'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy "propias" on %I for all using (exists (select 1 from investigacion i where i.id = investigacion_id and i.usuario_id = auth.uid()))',
      t
    );
  end loop;
end $$;

alter table cita enable row level security;
create policy "propias" on cita for all using (
  exists (
    select 1 from afirmacion a join investigacion i on i.id = a.investigacion_id
    where a.id = afirmacion_id and i.usuario_id = auth.uid()
  )
);
