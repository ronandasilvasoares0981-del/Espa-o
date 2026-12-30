-- ============================================================
-- 10_opcional_trava_fichas.sql  |  OPCIONAL: trava do que o player já colocou na ficha
-- Equipamentos, skills, talentos e mutações: o player adiciona; depois de colocados, só o mestre altera.
-- Ficha criada ou importada por player começa com barras e atributos padrão.
-- Rode DEPOIS do 05. Rodar o 02 ou o 05 de novo desliga a trava; para religar, rode este arquivo outra vez.
-- ============================================================

-- Listas que o player só pode AUMENTAR: o que já foi colocado fica como estava (só o mestre edita, reordena ou remove).
-- Item novo do player entra no fim, nasce no rank F e não pode se passar por item de carta ou da loja.
create or replace function public.sys_lock_list(antes jsonb, depois jsonb, com_rank boolean, criando boolean)
returns jsonb language plpgsql volatile set search_path = public as $$
declare lista jsonb; el jsonb; ident text;
begin
  lista := case when jsonb_typeof(antes) = 'array' then antes else '[]'::jsonb end;
  if jsonb_typeof(depois) is distinct from 'array' then return lista; end if;
  for el in select value from jsonb_array_elements(depois) loop
    if jsonb_typeof(el) <> 'object' or btrim(coalesce(el->>'name', '')) = '' then continue; end if;
    ident := coalesce(el->>'id', '');
    if ident = '' then
      if not criando then continue; end if;
      ident := gen_random_uuid()::text;
    end if;
    if exists (select 1 from jsonb_array_elements(lista) x where x->>'id' = ident) then continue; end if;
    el := (el - array['card','origin','rank']) || jsonb_build_object('id', ident);
    if com_rank then el := el || '{"rank":"F"}'::jsonb; end if;
    lista := lista || jsonb_build_array(el);
  end loop;
  return lista;
end $$;

create or replace function public.characters_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  priv boolean := public.is_master() or coalesce(current_setting('app.system_write', true), '') = '1';
  keys text[] := array['bars','attrs','attrMax','effects','coins','inventory','level','xp','points'];
  listas jsonb; k text;
begin
  if not priv then
    new.data := case when jsonb_typeof(new.data) = 'object' then new.data else '{}'::jsonb end;
    listas := case when jsonb_typeof(new.data->'lists') = 'object' then new.data->'lists' else '{}'::jsonb end;
    foreach k in array array['equipamentos','skills','talentos','mutacoes'] loop
      listas := listas || jsonb_build_object(k, public.sys_lock_list(
        case when tg_op = 'UPDATE' then old.data #> array['lists', k] end, listas->k, k in ('skills','talentos'), tg_op = 'INSERT'));
    end loop;
    new.data := new.data || jsonb_build_object('lists', listas);
  end if;

  if tg_op = 'INSERT' then
    if not priv then
      -- ficha nova (ou importada) do player sempre começa com os valores padrão do Sistema
      new.data := (new.data - keys) || '{
        "bars":{"insanidade":{"cur":0,"max":100},"sangue":{"cur":30,"max":30},"mana":{"cur":10,"max":10},"resistencia":{"cur":15,"max":15}},
        "attrs":{"fisico":0,"foco":0,"mental":0},"attrMax":{"fisico":20,"foco":20,"mental":20}}'::jsonb;
    end if;
    return new;
  end if;

  new.rev := old.rev + 1;
  new.updated_at := now();
  new.created_at := old.created_at;
  if not public.is_master() then
    new.owner_id := old.owner_id;
    new.is_npc   := old.is_npc;
  end if;
  if not priv then
    new.data := (new.data - keys) || jsonb_strip_nulls(jsonb_build_object(
      'bars', old.data->'bars', 'attrs', old.data->'attrs', 'attrMax', old.data->'attrMax',
      'effects', old.data->'effects', 'coins', old.data->'coins', 'inventory', old.data->'inventory',
      'level', old.data->'level', 'xp', old.data->'xp', 'points', old.data->'points'));
  end if;
  return new;
end $$;

revoke execute on function public.sys_lock_list(jsonb, jsonb, boolean, boolean), public.characters_guard() from public, anon, authenticated;
