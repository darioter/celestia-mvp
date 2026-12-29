-- Canasta: suma Disco y Vea (Cencosud, mismo catálogo VTEX y mismos SKUs que Jumbo; verificado 2026-12-29: 167/167 con precio).
-- No borra nada: agrega las dos URLs al pedido de los lunes y copia los productos de Jumbo para cada súper nuevo.
create or replace function public.canasta_pedir() returns integer language plpgsql security definer set search_path to 'public', 'net' as $function$
declare r record; n int := 0; base text; u text;
begin
  for r in select * from public.canasta_productos where activo loop
    if r.super = 'newgarden' then
      u := 'https://newgarden.com.ar/' || r.sku;
    else
      base := case r.super when 'jumbo' then 'https://www.jumbo.com.ar' when 'carrefour' then 'https://www.carrefour.com.ar'
                           when 'dia' then 'https://diaonline.supermercadosdia.com.ar' when 'changomas' then 'https://www.masonline.com.ar'
                           when 'disco' then 'https://www.disco.com.ar' when 'vea' then 'https://www.vea.com.ar' end;
      if base is null then continue; end if;
      u := base || '/api/catalog_system/pub/products/search?fq=skuId:' || r.sku;
    end if;
    insert into public.canasta_pedidos(request_id, super, clave, sku) values (net.http_get(url := u, timeout_milliseconds := 30000), r.super, r.clave, r.sku);
    n := n + 1;
  end loop;
  return n;
end $function$;

insert into public.canasta_productos (clave, nombre, super, sku, activo)
select j.clave, j.nombre, s.super, j.sku, true
from public.canasta_productos j
cross join (values ('disco'), ('vea')) as s(super)
where j.super = 'jumbo' and j.activo
  and not exists (select 1 from public.canasta_productos p where p.super = s.super and p.sku = j.sku);
