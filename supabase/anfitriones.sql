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

-- 2026-12-15 (2): comisiones. Las reservas y pedidos guardan el código del anfitrión que los trajo.
alter table public.reservas add column if not exists anfitrion_codigo text;
alter table public.pedidos_cajas add column if not exists anfitrion_codigo text;
create index if not exists reservas_anfitrion_idx on public.reservas (anfitrion_codigo) where anfitrion_codigo is not null;
create index if not exists pedidos_cajas_anfitrion_idx on public.pedidos_cajas (anfitrion_codigo) where anfitrion_codigo is not null;

-- Solo vale el código de un socio activo; cualquier otro se descarta.
create or replace function public.validar_anfitrion_codigo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.anfitrion_codigo is not null then
    new.anfitrion_codigo := upper(trim(new.anfitrion_codigo));
    if not exists (select 1 from public.anfitriones a where a.codigo = new.anfitrion_codigo and a.estado = 'socio') then
      new.anfitrion_codigo := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tg_reservas_anfitrion on public.reservas;
create trigger tg_reservas_anfitrion before insert on public.reservas for each row execute function public.validar_anfitrion_codigo();
drop trigger if exists tg_pedidos_anfitrion on public.pedidos_cajas;
create trigger tg_pedidos_anfitrion before insert on public.pedidos_cajas for each row execute function public.validar_anfitrion_codigo();

-- Pagos de comisión por mes (uno por socio y mes).
create table if not exists public.anfitrion_pagos (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  codigo text not null,
  mes text not null,              -- 'YYYY-MM'
  monto integer not null,
  detalle jsonb,
  unique (codigo, mes)
);
alter table public.anfitrion_pagos enable row level security;
drop policy if exists anfitrion_pagos_admin on public.anfitrion_pagos;
create policy anfitrion_pagos_admin on public.anfitrion_pagos for all to authenticated using (public.es_admin()) with check (public.es_admin());
revoke all on public.anfitrion_pagos from anon;
