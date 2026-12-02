-- Migração 12 — endurecimento de segurança (revisão geral de 02/12/2026)
-- Pode rodar mais de uma vez.

-- 1) Chave de ajuste: exigir 2 etapas do gerente (ligar só DEPOIS de o gerente ativar o 2FA)
create table if not exists public.app_settings (key text primary key, value text not null);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from authenticated, anon;
insert into public.app_settings (key, value) values ('require_manager_mfa', 'off') on conflict (key) do nothing;

create or replace function public._aal_ok()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
      then coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    when (select value from public.app_settings where key = 'require_manager_mfa') = 'on'
         and exists (select 1 from public.profiles where id = auth.uid() and role = 'gerente')
      then false          -- gerente sem 2FA ativado: bloqueado até ativar
    else true
  end;
$$;

-- 2) Limite de tentativas: sem corrida, e a limpeza não roda a cada chamada
create or replace function public._throttle(p_kind text, p_max integer, p_window interval)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(coalesce(auth.uid()::text, '') || ':' || p_kind, 0));
  if random() < 0.05 then
    delete from public.rate_events where at < now() - interval '2 days';
  end if;
  if (select count(*) from public.rate_events
       where user_id = auth.uid() and kind = p_kind and at > now() - p_window) >= p_max then
    raise exception 'Muitas tentativas em pouco tempo. Aguarde um pouco e tente de novo.' using errcode = '54000';
  end if;
  insert into public.rate_events (user_id, kind) values (auth.uid(), p_kind);
end;
$$;

-- register_customer: erro de validação agora é DEVOLVIDO (não lançado), assim a tentativa
-- continua contada no limite e não dá para sondar CPF/CNPJ sem gastar tentativas.
drop function if exists public.register_customer(jsonb, text);
create or replace function public.register_customer(p_data jsonb, p_terms text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_customer_account();
  perform public._throttle('cadastro', 8, interval '1 hour');
  begin
    perform public._save_customer(public._customer_clean(p_data), p_terms);
  exception when others then
    return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
  update auth.users set raw_user_meta_data = raw_user_meta_data - 'cad' where id = auth.uid();
  return jsonb_build_object('ok', true);
end;
$$;

-- complete_registration: depois de gravar, apaga os dados pessoais guardados no cadastro da conta
create or replace function public.complete_registration()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare m jsonb;
begin
  perform public._require_customer_account();
  if exists (select 1 from public.customers where id = auth.uid()) then
    update auth.users set raw_user_meta_data = raw_user_meta_data - 'cad' where id = auth.uid();
    return true;
  end if;
  select u.raw_user_meta_data into m from auth.users u where u.id = auth.uid();
  if m is null or m -> 'cad' is null or jsonb_typeof(m -> 'cad') <> 'object' then
    return false;
  end if;
  perform public._throttle('cadastro', 8, interval '1 hour');
  perform public._save_customer(public._customer_clean(m -> 'cad'), m ->> 'terms');
  update auth.users set raw_user_meta_data = raw_user_meta_data - 'cad' where id = auth.uid();
  return true;
end;
$$;

-- 3) Cliente bloqueado recebe mensagem própria
create or replace function public._require_customer_account()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if found and p.role = 'cliente' and not p.active then
    raise exception 'Conta bloqueada. Fale com a empresa.' using errcode = '42501';
  end if;
  if not found or not p.active or p.role <> 'cliente' then
    raise exception 'Acesso não autorizado.' using errcode = '42501';
  end if;
  return p;
end;
$$;

-- 4) Fotos: só do projeto, só jpg nas pastas esperadas; fotos de PRODUTO (vitrine pública) só o gerente
create or replace function public._photo_url_ok(p_url text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_url ~ '^https://ynmznvsqirwcqibpchon\.supabase\.co/storage/v1/object/public/fotos/(parts|products)/[A-Za-z0-9._-]+\.jpg$';
$$;

create or replace function public.set_photo(p_kind text, p_id uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_kind = 'product' then
    perform public._require_manager();
  else
    perform public._require_active();
  end if;
  if p_url is not null and not public._photo_url_ok(p_url) then
    raise exception 'Endereço de foto inválido.';
  end if;
  if p_kind = 'part' then
    update public.parts set photo_url = p_url where id = p_id;
  elsif p_kind = 'product' then
    update public.products
       set photo_url = p_url,
           photos = case when p_url is null then '[]'::jsonb else jsonb_build_array(p_url) end
     where id = p_id;
  else
    raise exception 'Tipo inválido.';
  end if;
  if not found then
    raise exception 'Item não encontrado.';
  end if;
end;
$$;

create or replace function public.add_product_photo(p_id uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_photos jsonb;
begin
  perform public._require_manager();
  if p_url is null or not public._photo_url_ok(p_url) then
    raise exception 'Endereço de foto inválido.';
  end if;
  select photos into v_photos from public.products where id = p_id for update;
  if not found then
    raise exception 'Produto não encontrado.';
  end if;
  if jsonb_array_length(v_photos) >= 6 then
    raise exception 'Cada produto aceita até 6 fotos. Remova uma para adicionar outra.';
  end if;
  v_photos := v_photos || to_jsonb(p_url);
  update public.products set photos = v_photos, photo_url = v_photos ->> 0 where id = p_id;
end;
$$;

create or replace function public.remove_product_photo(p_id uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_photos jsonb;
begin
  perform public._require_manager();
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_photos
    from public.products p, jsonb_array_elements(p.photos) e
   where p.id = p_id and e #>> '{}' <> p_url;
  update public.products set photos = v_photos, photo_url = v_photos ->> 0 where id = p_id;
  if not found then
    raise exception 'Produto não encontrado.';
  end if;
end;
$$;

create or replace function public.cover_product_photo(p_id uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_photos jsonb;
begin
  perform public._require_manager();
  select jsonb_build_array(p_url) || coalesce(jsonb_agg(e), '[]'::jsonb) into v_photos
    from public.products p, jsonb_array_elements(p.photos) e
   where p.id = p_id and e #>> '{}' <> p_url;
  if v_photos is null or not exists (select 1 from public.products where id = p_id and photos @> to_jsonb(p_url)) then
    raise exception 'Foto não encontrada neste produto.';
  end if;
  update public.products set photos = v_photos, photo_url = v_photos ->> 0 where id = p_id;
end;
$$;

-- armazenamento: pastas fixas; a de produtos é só do gerente
drop policy if exists fotos_upload on storage.objects;
create policy fotos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (
    (name like 'parts/%' and public.is_active()) or (name like 'products/%' and public.is_manager())));

drop policy if exists fotos_delete on storage.objects;
create policy fotos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (
    (name like 'parts/%' and public.is_active()) or (name like 'products/%' and public.is_manager())));

-- 5) Aba Usuários: contas "painel" só aparecem com e-mail confirmado (cadastros em massa não poluem a lista)
create or replace function public.list_users()
returns table (id uuid, email text, name text, role text, active boolean, last_sign_in_at timestamptz, origin text)
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_manager();
  return query
    select p.id, u.email::text, p.name, p.role, p.active, u.last_sign_in_at, p.origin
      from public.profiles p
      join auth.users u on u.id = p.id
     where p.role <> 'cliente' or (p.origin = 'painel' and u.email_confirmed_at is not null)
     order by lower(p.name), u.email;
end;
$$;

-- 6) Exclusão de conta: o endereço de entrega escrito na observação das solicitações aprovadas também é apagado
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_customer_account();
  perform public._throttle('excluir_conta', 3, interval '1 day');
  delete from public.requests where customer_id = auth.uid() and status <> 'aprovada';
  update public.requests
     set customer_id = null,
         note = regexp_replace(coalesce(note, ''), '^ENTREGA em [^|]*', 'ENTREGA (endereço apagado) ')
   where customer_id = auth.uid();
  perform public._audit('cliente_excluiu_conta', '');
  delete from auth.users where id = auth.uid();
end;
$$;

-- 7) Desempenho do RLS: avalia a função uma vez por consulta, não por linha
drop policy if exists parts_select on public.parts;
create policy parts_select on public.parts for select to authenticated using ((select public.is_active()));
drop policy if exists products_select on public.products;
create policy products_select on public.products for select to authenticated using ((select public.is_active()));
drop policy if exists bom_select on public.bom;
create policy bom_select on public.bom for select to authenticated using ((select public.is_active()));
drop policy if exists movements_select on public.movements;
create policy movements_select on public.movements for select to authenticated using ((select public.is_active()));

-- permissões
revoke execute on function public._photo_url_ok(text) from public, anon, authenticated;
revoke execute on function public.register_customer(jsonb, text) from public, anon, authenticated;
grant execute on function public.register_customer(jsonb, text) to authenticated;
