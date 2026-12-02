-- Migração 13 — pedido finalizado passa a "Aguardando envio" e depois "Enviado".
-- Pode rodar mais de uma vez.

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('aberto', 'aguardando_envio', 'enviado', 'concluido', 'cancelado'));

-- pedidos já concluídos antes desta migração contam como enviados
update public.orders set status = 'enviado' where status = 'concluido';

-- Finalizar: dá baixa nos montados e deixa o pedido "Aguardando envio"
create or replace function public.finish_order(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me      public.profiles;
  o       public.orders;
  x       record;
  v_short text := '';
begin
  me := public._require_manager();
  select * into o from public.orders where id = p_id for update;
  if not found then
    raise exception 'Pedido não encontrado.';
  end if;
  if o.status <> 'aberto' then
    raise exception 'Este pedido não está em andamento.';
  end if;

  perform 1 from public.products
   where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(o.items) e)
   order by id for update;

  for x in
    select (e ->> 'product_id')::uuid as product_id, e ->> 'name' as name, (e ->> 'qty')::integer as qty,
           coalesce(p.ready, 0) as ready, p.id is null as gone
      from jsonb_array_elements(o.items) e
      left join public.products p on p.id = (e ->> 'product_id')::uuid
  loop
    if x.gone then
      raise exception 'O produto "%" não existe mais. Edite o pedido.', x.name;
    end if;
    if x.ready < x.qty then
      v_short := v_short || case when v_short = '' then '' else '; ' end
                 || format('%s (precisa %s, prontos %s)', x.name, x.qty, x.ready);
    end if;
  end loop;
  if v_short <> '' then
    raise exception 'Ainda faltam produtos montados: %.', v_short;
  end if;

  for x in select (e ->> 'product_id')::uuid as product_id, e ->> 'name' as name, (e ->> 'qty')::integer as qty from jsonb_array_elements(o.items) e loop
    update public.products set ready = ready - x.qty where id = x.product_id;
    insert into public.ready_log (product_id, product_name, delta, kind, note, user_name)
    values (x.product_id, x.name, -x.qty, 'pedido', 'Pedido #' || o.num, me.name);
  end loop;

  update public.orders
     set status = 'aguardando_envio', updated_at = clock_timestamp(),
         log = log || jsonb_build_array(jsonb_build_object('at', clock_timestamp(), 'by', me.name, 'action', 'finalizado', 'detail', ''))
   where id = p_id;
end;
$$;

-- Envio (gerente): p_shipped = true marca como enviado; false volta para "aguardando envio" (corrigir engano)
create or replace function public.ship_order(p_id uuid, p_shipped boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me public.profiles;
  o  public.orders;
begin
  me := public._require_manager();
  select * into o from public.orders where id = p_id for update;
  if not found then
    raise exception 'Pedido não encontrado.';
  end if;
  if coalesce(p_shipped, true) then
    if o.status <> 'aguardando_envio' then
      raise exception 'Só um pedido finalizado, aguardando envio, pode ser marcado como enviado.';
    end if;
    update public.orders
       set status = 'enviado', updated_at = clock_timestamp(),
           log = log || jsonb_build_array(jsonb_build_object('at', clock_timestamp(), 'by', me.name, 'action', 'enviado', 'detail', ''))
     where id = p_id;
  else
    if o.status not in ('enviado', 'concluido') then
      raise exception 'Este pedido não está marcado como enviado.';
    end if;
    update public.orders
       set status = 'aguardando_envio', updated_at = clock_timestamp(),
           log = log || jsonb_build_array(jsonb_build_object('at', clock_timestamp(), 'by', me.name, 'action', 'voltou para aguardando envio', 'detail', ''))
     where id = p_id;
  end if;
end;
$$;

revoke execute on function public.ship_order(uuid, boolean) from public, anon, authenticated;
grant execute on function public.ship_order(uuid, boolean) to authenticated;
