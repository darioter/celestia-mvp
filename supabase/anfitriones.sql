-- Anfitriones (Airbnb, Booking, alquiler temporario, inmobiliarias) que piden info para recomendar Celestia.
-- Se inserta solo desde /api/anfitrion con la service key; el admin lo lee con es_admin().
create table if not exists public.anfitriones (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  nombre      text not null,
  email       text not null,
  tel         text,
  perfil      text,            -- dueno | coanfitrion | inmobiliaria | hotel
  plataformas text[],          -- airbnb, booking, propia, otra
  zona        text,
  propiedades int,
  link        text,
  mensaje     text,
  estado      text not null default 'nuevo',   -- nuevo | contactado | socio | descartado
  codigo      text unique,     -- ANF-XXXX cuando pasa a socio
  comision    numeric not null default 10,
  notas       text
);

alter table public.anfitriones enable row level security;

drop policy if exists anfitriones_admin_all on public.anfitriones;
create policy anfitriones_admin_all on public.anfitriones
  for all to authenticated using (public.es_admin()) with check (public.es_admin());

revoke all on public.anfitriones from anon;

-- 2026-12-15: circuito de alta en el admin (documentación + visita a la propiedad)
alter table public.anfitriones
  add column if not exists docs jsonb not null default '{}'::jsonb,       -- checklist de documentación validada
  add column if not exists archivos jsonb not null default '[]'::jsonb,   -- ["docs-chefs:anfitriones/<id>/<archivo>", …] (bucket privado)
  add column if not exists visita_fecha timestamptz,
  add column if not exists visita jsonb not null default '{}'::jsonb,     -- checklist de la instalación
  add column if not exists visita_hecha boolean not null default false;
