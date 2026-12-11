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
