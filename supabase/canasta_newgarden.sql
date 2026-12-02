-- Canasta: suma New Garden (dietética, Magento) + faltantes vegetarianos en Jumbo/Carrefour (relevado 2026-12-02).
-- New Garden no tiene API: el "sku" es la ruta del producto y el precio se lee del <meta property="product:price:amount">.

create or replace function public.canasta_pedir() returns integer language plpgsql security definer set search_path to 'public', 'net' as $function$
declare r record; n int := 0; base text; u text;
begin
  for r in select * from public.canasta_productos where activo loop
    if r.super = 'newgarden' then
      u := 'https://newgarden.com.ar/' || r.sku;
    else
      base := case r.super when 'jumbo' then 'https://www.jumbo.com.ar' when 'carrefour' then 'https://www.carrefour.com.ar'
                           when 'dia' then 'https://diaonline.supermercadosdia.com.ar' when 'changomas' then 'https://www.masonline.com.ar' end;
      if base is null then continue; end if;
      u := base || '/api/catalog_system/pub/products/search?fq=skuId:' || r.sku;
    end if;
    insert into public.canasta_pedidos(request_id, super, clave, sku) values (net.http_get(url := u, timeout_milliseconds := 30000), r.super, r.clave, r.sku);
    n := n + 1;
  end loop;
  return n;
end $function$;

create or replace function public.canasta_procesar() returns integer language plpgsql security definer set search_path to 'public', 'net' as $function$
declare r record; pr numeric; nm text; n int := 0;
begin
  for r in select p.*, h.content, h.status_code from public.canasta_pedidos p join net._http_response h on h.id = p.request_id where not p.procesado loop
    pr := null; nm := null;
    if r.status_code = 200 then
      begin
        if r.super = 'newgarden' then
          pr := nullif(substring(r.content from 'product:price:amount"\s+content="([0-9.]+)"'), '')::numeric;
          nm := substring(r.content from 'og:title"\s+content="([^"]+)"');
        else
          select (it->'sellers'->0->'commertialOffer'->>'Price')::numeric, prod->>'productName' into pr, nm
          from jsonb_array_elements(r.content::jsonb) prod, jsonb_array_elements(prod->'items') it where it->>'itemId' = r.sku limit 1;
        end if;
      exception when others then pr := null; end;
      if pr > 0 then
        insert into public.canasta_precios(fecha, super, clave, sku, nombre, precio) values (r.fecha, r.super, r.clave, r.sku, nm, pr)
        on conflict (fecha, super, sku) do update set precio = excluded.precio, nombre = excluded.nombre;
        n := n + 1;
      end if;
    end if;
    update public.canasta_pedidos set procesado = true where request_id = r.request_id;
  end loop;
  return n;
end $function$;

insert into public.canasta_productos (clave, nombre, super, sku, activo)
select v.clave, coalesce((select p.nombre from public.canasta_productos p where p.clave = v.clave limit 1), v.nombre), v.super, v.sku, true
from (values
('quinoa','Quinoa','newgarden','quinoa-x-1-kg.html'),
('nueces','Nueces','newgarden','nuez-pelada-mariposa-extra-light-x-600-g.html'),
('almendras','Almendras','newgarden','almendras-peladas-x-1-kg.html'),
('tahini','Tahini (pasta de sésamo)','newgarden','pasta-de-sesamo-tahini-sin-tacc-al-kanater-400-gr.html'),
('curry','Curry en polvo','newgarden','curry-en-polvo-100-g.html'),
('sesamo','Semillas de sésamo','newgarden','semilla-de-sesamo-blanco-x-250-g.html'),
('chia','Semillas de chía','newgarden','semilla-de-chia-x-1-kg.html'),
('semillas_girasol','Semillas de girasol','newgarden','semilla-de-girasol-pelado-x-1-kg.html'),
('mix_semillas','Mix de semillas','newgarden','mix-de-semillas-x-1-kg.html'),
('arroz_integral','Arroz integral yamaní','newgarden','arroz-integral-yamani-x-1-25-kg.html'),
('avena','Avena arrollada','newgarden','avena-arrollada-fina-x-500-gr-new-garden.html'),
('coco_rallado','Coco rallado','newgarden','coco-rallado-fino-350g.html'),
('levadura_nutricional','Levadura nutricional','newgarden','levadura-natural-titan-en-copos-sin-tacc-x-200-gr.html'),
('lentejas','Lentejas','newgarden','lenteja-x-1-25-kg.html'),
('garbanzos','Garbanzos','newgarden','garbanzo-sauco-comun-1-kg.html'),
('caju','Castañas de cajú','newgarden','castanas-de-caju-crudas-especiales-dunorte-350g.html'),
('mani','Maní tostado','newgarden','mani-repelado-tostado-sin-sal-x-1-kg.html'),
('datiles','Dátiles medjool','newgarden','datil-medjool-x-500-g.html'),
('harina_almendras','Harina de almendras','newgarden','harina-de-almendra-x-500-g.html'),
('pasas','Pasas de uva','newgarden','pasa-de-uva-negra-x-400-g.html'),
('pistacho','Pistachos pelados','newgarden','pistacho-pelado-x-250-g.html'),
('gluten','Gluten de trigo (seitán)','newgarden','gluten-de-trigo-500-g.html'),
('tofu','Tofu','jumbo','405748'),
('tofu','Tofu','jumbo','3088822'),
('leche_coco','Leche de coco','jumbo','43832'),
('coliflor','Coliflor','jumbo','10215'),
('coliflor','Coliflor','carrefour','15626'),
('basmati','Arroz basmati','jumbo','3085641'),
('remolacha','Remolacha','jumbo','167703'),
('remolacha','Remolacha','carrefour','11181'),
('lasagna','Láminas de lasaña','jumbo','244006'),
('lasagna','Láminas de lasaña','carrefour','171410'),
('quinoa','Quinoa','carrefour','9049')
) as v(clave, nombre, super, sku)
where not exists (select 1 from public.canasta_productos p where p.super = v.super and p.sku = v.sku);

-- Primer relevamiento ya (solo de lo nuevo), fechado con el último relevamiento para no crear un índice nuevo a mitad de semana.
do $$ declare r record; u text; f date := (select max(fecha) from public.canasta_precios); begin
  for r in select * from public.canasta_productos where activo and (super = 'newgarden' or clave in ('tofu','leche_coco','coliflor','basmati','remolacha','lasagna','quinoa')) loop
    u := case when r.super = 'newgarden' then 'https://newgarden.com.ar/' || r.sku
              when r.super = 'jumbo' then 'https://www.jumbo.com.ar/api/catalog_system/pub/products/search?fq=skuId:' || r.sku
              else 'https://www.carrefour.com.ar/api/catalog_system/pub/products/search?fq=skuId:' || r.sku end;
    insert into public.canasta_pedidos(request_id, super, clave, sku, fecha) values (net.http_get(url := u, timeout_milliseconds := 30000), r.super, r.clave, r.sku, f);
  end loop;
end $$;
select count(*) as pedidos_nuevos from public.canasta_pedidos where not procesado;

-- New Garden devuelve el og:title con entidades HTML (&#x20; …): se limpian al guardar.
create or replace function public.canasta_ng_nombre(t text) returns text language sql immutable as $f$ select replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(t,'&#x20;',' '),'&#xF1;','ñ'),'&#xE1;','á'),'&#xE9;','é'),'&#xED;','í'),'&#xF3;','ó'),'&#xFA;','ú'),'&#x2F;','/'),'&#x28;','('),'&#x29;',')'),'&#x2E;','.'),'&#x2C;',','),'&amp;','&') $f$;
update public.canasta_precios set nombre = public.canasta_ng_nombre(nombre) where super = 'newgarden';
create or replace function public.tg_canasta_ng_nombre() returns trigger language plpgsql as $f$ begin if new.super = 'newgarden' then new.nombre := public.canasta_ng_nombre(new.nombre); end if; return new; end $f$;
drop trigger if exists canasta_ng_nombre on public.canasta_precios;
create trigger canasta_ng_nombre before insert or update on public.canasta_precios for each row execute function public.tg_canasta_ng_nombre();

-- Carrefour a granel (x kg) para chía, sésamo y cajú, como segunda fuente.
insert into public.canasta_productos (clave, nombre, super, sku, activo)
select v.clave, v.nombre, v.super, v.sku, true from (values
('chia','Semillas de chía','carrefour','6760'),
('sesamo','Semillas de sésamo','carrefour','250173'),
('caju','Castañas de cajú','carrefour','187133')
) as v(clave, nombre, super, sku)
where not exists (select 1 from public.canasta_productos p where p.super = v.super and p.sku = v.sku);
