-- Chef semanal: fichas de clientes, menús propuestos por jornada y planes adjuntos.
-- Solo el admin (public.es_admin(), definida en seguridad_rls.sql) lee y escribe.

create table if not exists public.semanal_clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  tel text,
  email text,
  barrio text,
  personas int default 2,
  comidas text default 'cena',            -- cena | almuerzo | ambas
  objetivo text,                          -- ej: masa muscular, comer sano
  restricciones text,                     -- alergias, intolerancias
  preferencias text,                      -- gustos, lo que no come
  honorario numeric,
  viaticos numeric,
  compras text default 'cliente',         -- cliente | chef
  plan_path text,                         -- archivo en el bucket semanal-planes
  plan_nombre text,
  notas text,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.semanal_menus (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.semanal_clientes(id) on delete cascade,
  fecha date,
  estado text not null default 'propuesto', -- propuesto | aprobado | cocinado
  platos jsonb not null default '[]'::jsonb, -- [{plato, proteina, hidrato, verduras, grasa, porciones, guarda}]
  extras text,
  compras text,
  notas text,
  archivo_path text,
  archivo_nombre text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists semanal_menus_cliente_idx on public.semanal_menus (cliente_id, fecha desc);

alter table public.semanal_clientes enable row level security;
alter table public.semanal_menus enable row level security;
drop policy if exists semanal_clientes_admin on public.semanal_clientes;
create policy semanal_clientes_admin on public.semanal_clientes for all
  using (public.es_admin()) with check (public.es_admin());
drop policy if exists semanal_menus_admin on public.semanal_menus;
create policy semanal_menus_admin on public.semanal_menus for all
  using (public.es_admin()) with check (public.es_admin());

-- Bucket privado para planes nutricionales y archivos de menú
insert into storage.buckets (id, name, public)
values ('semanal-planes', 'semanal-planes', false)
on conflict (id) do nothing;
drop policy if exists "semanal planes admin" on storage.objects;
create policy "semanal planes admin" on storage.objects for all to authenticated
  using (bucket_id = 'semanal-planes' and public.es_admin())
  with check (bucket_id = 'semanal-planes' and public.es_admin());
