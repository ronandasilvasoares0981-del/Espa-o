-- ============================================================
-- 02_funcoes_e_rls.sql  |  funções auxiliares, gatilhos e RLS
-- ============================================================

-- É mestre?
create or replace function public.is_master()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.masters where user_id = auth.uid());
$$;

-- Parties que o usuário enxerga (dono, dono de personagem membro, ou NPC compartilhado com ele)
create or replace function public.my_party_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from public.parties p where p.owner_id = auth.uid()
  union
  select pm.party_id from public.party_members pm
    join public.characters c on c.id = pm.character_id where c.owner_id = auth.uid()
  union
  select pm.party_id from public.party_members pm
    join public.npc_shares s on s.character_id = pm.character_id where s.user_id = auth.uid();
$$;

-- Gatilho: sobe a revisão, atualiza updated_at e impede que player mude dono/tipo
-- nem as chaves que só o mestre altera (igual ao 05: assim, rodar este arquivo de novo não desfaz a proteção)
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

revoke execute on function public.sys_lock_list(jsonb, jsonb, boolean, boolean) from public, anon, authenticated;

drop trigger if exists characters_guard_trg on public.characters;
create trigger characters_guard_trg before insert or update on public.characters
  for each row execute function public.characters_guard();

-- ---------------- RLS ----------------
alter table public.masters       enable row level security;
alter table public.characters    enable row level security;
alter table public.npc_shares    enable row level security;
alter table public.rolls         enable row level security;
alter table public.parties       enable row level security;
alter table public.party_members enable row level security;
alter table public.combats       enable row level security;

-- masters: cada um só descobre se ele mesmo é mestre
drop policy if exists masters_self on public.masters;
create policy masters_self on public.masters for select using (user_id = auth.uid());

-- characters
drop policy if exists chars_select on public.characters;
create policy chars_select on public.characters for select using (
  owner_id = auth.uid()
  or public.is_master()
  or exists (select 1 from public.npc_shares s where s.character_id = id and s.user_id = auth.uid())
);
drop policy if exists chars_insert on public.characters;
create policy chars_insert on public.characters for insert with check (
  (owner_id = auth.uid() and is_npc = false) or (public.is_master() and is_npc = true)
);
drop policy if exists chars_update on public.characters;
create policy chars_update on public.characters for update using (
  (owner_id = auth.uid() and is_npc = false) or public.is_master()
) with check (
  (owner_id = auth.uid() and is_npc = false) or public.is_master()
);
drop policy if exists chars_delete on public.characters;
create policy chars_delete on public.characters for delete using (
  (owner_id = auth.uid() and is_npc = false) or public.is_master()
);

-- npc_shares: o player vê o que é dele; só o mestre cria/remove
drop policy if exists shares_select on public.npc_shares;
create policy shares_select on public.npc_shares for select using (user_id = auth.uid() or public.is_master());
drop policy if exists shares_write on public.npc_shares;
create policy shares_write on public.npc_shares for all using (public.is_master()) with check (public.is_master());

-- rolls: cada um grava as próprias; lê as próprias; o mestre lê todas
drop policy if exists rolls_select on public.rolls;
create policy rolls_select on public.rolls for select using (user_id = auth.uid() or public.is_master());
drop policy if exists rolls_insert on public.rolls;
create policy rolls_insert on public.rolls for insert with check (user_id = auth.uid());
drop policy if exists rolls_delete on public.rolls;
create policy rolls_delete on public.rolls for delete using (public.is_master());

-- parties
drop policy if exists parties_select on public.parties;
create policy parties_select on public.parties for select using (
  owner_id = auth.uid() or public.is_master() or id in (select public.my_party_ids())
);
drop policy if exists parties_insert on public.parties;
create policy parties_insert on public.parties for insert with check (owner_id = auth.uid());
drop policy if exists parties_update on public.parties;
create policy parties_update on public.parties for update using (owner_id = auth.uid() or public.is_master());
drop policy if exists parties_delete on public.parties;
create policy parties_delete on public.parties for delete using (owner_id = auth.uid() or public.is_master());

-- party_members: leitura direta; escrita só pelas funções abaixo
drop policy if exists pm_select on public.party_members;
create policy pm_select on public.party_members for select using (
  public.is_master() or party_id in (select public.my_party_ids())
);

-- combats: só o mestre
drop policy if exists combats_master on public.combats;
create policy combats_master on public.combats for all
  using (public.is_master() and master_id = auth.uid())
  with check (public.is_master() and master_id = auth.uid());
