-- Endurecimiento de accesos (2026-12-03), tras altas de prueba "pentest/probe" y pedidos de reseteo a las cuentas admin.
-- Idempotente: se puede correr de nuevo sin romper nada.

-- ───────── helpers ─────────

create or replace function public.es_chef_activo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chefs c where c.user_id = auth.uid() and c.estado = 'activo')
$$;

-- Mail del usuario SOLO si está verificado: entró con Google, confirmó el mail de verdad,
-- o es una cuenta anterior al 2026-12-03 (las de prueba se borraron). Sin esto, cualquiera podría
-- registrarse con el mail de un cliente (la confirmación por mail está apagada) y ver sus reservas.
create or replace function public.mi_email() returns text
language sql stable security definer set search_path = public, auth as $$
  select coalesce((
    select lower(u.email) from auth.users u
    where u.id = auth.uid() and (
      exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google' and lower(i.identity_data->>'email') = lower(u.email))
      or u.email_confirmed_at > u.created_at + interval '10 seconds'
      or u.created_at < '2026-12-03'::date)
  ), '-sin-verificar-')
$$;

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_email() in ('dario@dali-arquitectura.com.ar','celestiachefs@gmail.com')
$$;


-- ───────── calendario público: solo fecha / turno / estado ─────────
create or replace view public.reservas_publicas as
  select fecha, turno, estado from public.reservas
  where estado in ('reservada','confirmada','ofrecida','aceptada');
revoke all on public.reservas_publicas from anon, authenticated;
grant select on public.reservas_publicas to anon, authenticated;

-- "primera compra": solo dice si ese mail ya reservó, sin exponer nada más
create or replace function public.tiene_reservas(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.reservas where lower(email) = lower(trim(p_email)))
$$;
revoke all on function public.tiene_reservas(text) from public;
grant execute on function public.tiene_reservas(text) to anon, authenticated;

-- ───────── reservas ─────────
drop policy if exists "Admin puede actualizar" on public.reservas;
drop policy if exists "Admin puede eliminar reservas" on public.reservas;
drop policy if exists "Inserción pública de reservas" on public.reservas;
drop policy if exists "Lectura pública de fechas" on public.reservas;
drop policy if exists "reservas admin todo" on public.reservas;
drop policy if exists "reservas web inserta" on public.reservas;
drop policy if exists "reservas chef ve" on public.reservas;
drop policy if exists "reservas chef actualiza" on public.reservas;
drop policy if exists "reservas cliente ve" on public.reservas;
drop policy if exists "reservas cliente actualiza" on public.reservas;

create policy "reservas admin todo" on public.reservas for all
  using (public.es_admin()) with check (public.es_admin());
-- la web crea solicitudes nuevas (sin chef asignado y en estado inicial)
create policy "reservas web inserta" on public.reservas for insert to anon, authenticated
  with check (estado = 'reservada' and chef_id is null);
-- chef: lo suyo + lo ofrecido sin asignar (solo chefs aprobados)
create policy "reservas chef ve" on public.reservas for select to authenticated
  using (chef_id = auth.uid() or (estado = 'ofrecida' and chef_id is null and public.es_chef_activo()));
create policy "reservas chef actualiza" on public.reservas for update to authenticated
  using (chef_id = auth.uid() or (estado = 'ofrecida' and chef_id is null and public.es_chef_activo()))
  with check (chef_id = auth.uid() or chef_id is null);
-- cliente: solo las reservas con su mail
create policy "reservas cliente ve" on public.reservas for select to authenticated
  using (lower(email) = public.mi_email());
create policy "reservas cliente actualiza" on public.reservas for update to authenticated
  using (lower(email) = public.mi_email()) with check (lower(email) = public.mi_email());

-- ───────── bloqueos: lectura pública (son fechas), escritura solo admin ─────────
drop policy if exists "Admin puede eliminar bloqueos" on public.bloqueos;
drop policy if exists "Admin puede insertar bloqueos" on public.bloqueos;
drop policy if exists "bloqueos admin todo" on public.bloqueos;
create policy "bloqueos admin todo" on public.bloqueos for all
  using (public.es_admin()) with check (public.es_admin());

-- ───────── coupons (juego): se pueden crear sin usar, solo admin los lee ─────────
drop policy if exists "insert_coupon" on public.coupons;
drop policy if exists "read_own_coupon" on public.coupons;
drop policy if exists "coupons juego crea" on public.coupons;
drop policy if exists "coupons admin todo" on public.coupons;
create policy "coupons juego crea" on public.coupons for insert to anon, authenticated
  with check (coalesce(used, false) = false and used_at is null);
create policy "coupons admin todo" on public.coupons for all
  using (public.es_admin()) with check (public.es_admin());

-- ───────── mensajes: solo participantes de la reserva ─────────
drop policy if exists "authenticated select mensajes" on public.mensajes;
drop policy if exists "authenticated insert mensajes" on public.mensajes;
drop policy if exists "Insertar mensajes" on public.mensajes;
drop policy if exists "Ver mensajes propios" on public.mensajes;
drop policy if exists "mensajes participantes ven" on public.mensajes;
drop policy if exists "mensajes participantes escriben" on public.mensajes;
create policy "mensajes participantes ven" on public.mensajes for select to authenticated
  using (public.es_admin() or autor_id = auth.uid() or exists (
    select 1 from public.reservas r where r.id = mensajes.reserva_id
      and (r.chef_id = auth.uid() or lower(r.email) = public.mi_email())));
create policy "mensajes participantes escriben" on public.mensajes for insert to authenticated
  with check (autor_id = auth.uid() and (public.es_admin() or exists (
    select 1 from public.reservas r where r.id = mensajes.reserva_id
      and (r.chef_id = auth.uid() or lower(r.email) = public.mi_email()))));

-- ───────── chefs ─────────
-- el público ve solo datos de perfil de chefs activos (nada de DNI, CUIT, saldos, teléfono)
drop policy if exists "Chef ve su propio perfil" on public.chefs;
drop policy if exists "chefs propio perfil" on public.chefs;
drop policy if exists "chefs activos publico" on public.chefs;
drop policy if exists "Chef se registra" on public.chefs;
drop policy if exists "Chef edita su perfil" on public.chefs;
drop policy if exists "chefs edita propio" on public.chefs;
create policy "chefs propio perfil" on public.chefs for select to authenticated
  using (auth.uid() = user_id or auth.uid() = id);
create policy "chefs activos publico" on public.chefs for select to anon
  using (estado = 'activo');
create policy "chefs edita propio" on public.chefs for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke select on public.chefs from anon;
grant select (id, user_id, slug, nombre, apellido, bio, foto_url, instagram, anios_experiencia, especialidades,
              idiomas, tarifa_base, estado, verificado, rating_promedio, total_servicios, zonas_cobertura, created_at)
  on public.chefs to anon;

-- un chef no puede auto-aprobarse ni tocar su verificación / rating
create or replace function public.tg_chefs_protege() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.es_admin() or auth.role() = 'service_role' or current_setting('celestia.sistema', true) = '1'
     or (auth.uid() is null and current_user in ('postgres','supabase_admin')) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.estado := 'pendiente'; new.verificado := false; new.estado_docs := null;
    new.fecha_aprobacion := null; new.rating_promedio := null; new.total_servicios := 0;
    new.saldo_disponible := 0; new.saldo_retenido := 0;
  else
    new.estado := old.estado; new.verificado := old.verificado; new.estado_docs := old.estado_docs;
    new.fecha_aprobacion := old.fecha_aprobacion; new.rating_promedio := old.rating_promedio;
    new.total_servicios := old.total_servicios;
  end if;
  return new;
end $$;
drop trigger if exists chefs_protege on public.chefs;
create trigger chefs_protege before insert or update on public.chefs
  for each row execute function public.tg_chefs_protege();

-- rating del chef: lo recalcula la base cuando un cliente califica (el cliente ya no puede escribir en chefs)
create or replace function public.tg_reserva_rating() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.chef_id is not null and new.calificacion is distinct from old.calificacion then
    perform set_config('celestia.sistema', '1', true);
    update public.chefs set rating_promedio = (
      select round(avg(calificacion)::numeric, 1) from public.reservas where chef_id = new.chef_id and calificacion is not null)
    where user_id = new.chef_id;
    perform set_config('celestia.sistema', '', true);
  end if;
  return new;
end $$;
drop trigger if exists reserva_rating on public.reservas;
create trigger reserva_rating after update of calificacion on public.reservas
  for each row execute function public.tg_reserva_rating();

-- ───────── storage: nadie lista ni pisa archivos ajenos ─────────
drop policy if exists "Avatar público lectura" on storage.objects;
drop policy if exists "Avatar subida autenticado" on storage.objects;
drop policy if exists "Avatar actualizar autenticado" on storage.objects;
drop policy if exists "Avatar eliminar autenticado" on storage.objects;
drop policy if exists "avatares propios" on storage.objects;
drop policy if exists "avatares admin" on storage.objects;
-- cada usuario maneja su carpeta (<uid>/…, chefs/<uid>/…, facturas/<reserva del chef>/…)
create policy "avatares propios" on storage.objects for all to authenticated
  using (bucket_id = 'avatares' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or ((storage.foldername(name))[1] = 'chefs' and (storage.foldername(name))[2] = auth.uid()::text)
    or ((storage.foldername(name))[1] = 'facturas' and exists (select 1 from public.reservas r where r.id::text = (storage.foldername(name))[2] and r.chef_id = auth.uid()))))
  with check (bucket_id = 'avatares' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or ((storage.foldername(name))[1] = 'chefs' and (storage.foldername(name))[2] = auth.uid()::text)
    or ((storage.foldername(name))[1] = 'facturas' and exists (select 1 from public.reservas r where r.id::text = (storage.foldername(name))[2] and r.chef_id = auth.uid()))));
create policy "avatares admin" on storage.objects for all to authenticated
  using (bucket_id = 'avatares' and public.es_admin()) with check (bucket_id = 'avatares' and public.es_admin());

-- ───────── documentos de chefs (DNI, CV, título, facturas) en bucket PRIVADO ─────────
-- Antes estaban en "avatares" (público): con el id del chef se podía armar la URL del DNI.
insert into storage.buckets (id, name, public, file_size_limit)
values ('docs-chefs', 'docs-chefs', false, 10485760)
on conflict (id) do update set public = false;
drop policy if exists "docs chefs propios" on storage.objects;
drop policy if exists "docs chefs admin" on storage.objects;
create policy "docs chefs propios" on storage.objects for all to authenticated
  using (bucket_id = 'docs-chefs' and (
    ((storage.foldername(name))[1] = 'chefs' and (storage.foldername(name))[2] = auth.uid()::text)
    or ((storage.foldername(name))[1] = 'facturas' and exists (select 1 from public.reservas r where r.id::text = (storage.foldername(name))[2] and r.chef_id = auth.uid()))))
  with check (bucket_id = 'docs-chefs' and (
    ((storage.foldername(name))[1] = 'chefs' and (storage.foldername(name))[2] = auth.uid()::text)
    or ((storage.foldername(name))[1] = 'facturas' and exists (select 1 from public.reservas r where r.id::text = (storage.foldername(name))[2] and r.chef_id = auth.uid()))));
create policy "docs chefs admin" on storage.objects for all to authenticated
  using (bucket_id = 'docs-chefs' and public.es_admin()) with check (bucket_id = 'docs-chefs' and public.es_admin());

-- ───────── 2026-12-03 (2): todo privado ─────────
-- Fotos de perfil: el bucket "avatares" pasa a privado; en la base se guarda "avatares:<ruta>"
-- y /priv-files.js arma links firmados. Los DNI/CV/títulos originales se borraron del bucket público
-- (copias en "docs-chefs", privado). "casos-exito" queda público: son las fotos de la web.
update public.chefs set foto_url = 'avatares:' || split_part(split_part(foto_url, '/storage/v1/object/public/avatares/', 2), '?', 1)
  where foto_url like '%/storage/v1/object/public/avatares/%';
update public.clientes set avatar_url = 'avatares:' || split_part(split_part(avatar_url, '/storage/v1/object/public/avatares/', 2), '?', 1)
  where avatar_url like '%/storage/v1/object/public/avatares/%';
update storage.buckets set public = false where id = 'avatares';
-- Auth: "Confirm email" activado en el panel (Sign In / Providers).

-- ───────── alertas: aviso por mail en cada alta de cuenta o pedido de reseteo ─────────
-- El endpoint /api/alerta-auth verifica el evento contra Supabase antes de mandar el mail.
create or replace function public.tg_alerta_auth() returns trigger
language plpgsql security definer set search_path = public, net as $$
declare ev text;
begin
  if tg_op = 'INSERT' then ev := 'alta';
  elsif new.recovery_sent_at is distinct from old.recovery_sent_at and new.recovery_sent_at is not null then ev := 'recuperacion';
  else return new; end if;
  begin
    perform net.http_post(
      url := 'https://www.chefprivado.ar/api/alerta-auth',
      body := jsonb_build_object('user_id', new.id, 'evento', ev),
      headers := '{"Content-Type":"application/json"}'::jsonb,
      timeout_milliseconds := 5000);
  exception when others then null; -- nunca frenar un alta o login por la alerta
  end;
  return new;
end $$;
drop trigger if exists alerta_auth_alta on auth.users;
drop trigger if exists alerta_auth_recupero on auth.users;
create trigger alerta_auth_alta after insert on auth.users for each row execute function public.tg_alerta_auth();
create trigger alerta_auth_recupero after update of recovery_sent_at on auth.users for each row execute function public.tg_alerta_auth();
