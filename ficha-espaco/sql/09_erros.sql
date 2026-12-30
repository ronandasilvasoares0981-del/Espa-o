-- ============================================================
-- 09_erros.sql  |  Lista de erros do site: quando a tela de alguém quebra, o erro
--                  fica anotado e só o mestre vê (Painel do Mestre → Erros).
-- Cria 1 tabela e 1 função. Não altera nenhuma ficha. Pode rodar mais de uma vez.
-- ============================================================
create table if not exists public.client_errors (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null default 'script',
  message    text not null,
  stack      text not null default '',
  page       text not null default '',
  version    text not null default '',
  device     text not null default '',
  times      integer not null default 1,
  created_at timestamptz not null default now(),
  last_at    timestamptz not null default now()
);
create index if not exists client_errors_last on public.client_errors (last_at desc);
create index if not exists client_errors_user on public.client_errors (user_id, last_at desc);
alter table public.client_errors enable row level security;

-- só o mestre lê e apaga; ninguém grava direto na tabela
revoke all on public.client_errors from anon, authenticated;
grant select, delete on public.client_errors to authenticated;
drop policy if exists client_errors_select on public.client_errors;
create policy client_errors_select on public.client_errors for select to authenticated using (public.is_master());
drop policy if exists client_errors_delete on public.client_errors;
create policy client_errors_delete on public.client_errors for delete to authenticated using (public.is_master());

-- O site chama esta função quando algo quebra. Erro repetido no mesmo dia só soma no contador.
create or replace function public.log_client_error(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  msg text := left(btrim(coalesce(p->>'message', '')), 500);
  pg  text := left(coalesce(p->>'page', ''), 120);
begin
  if uid is null or msg = '' then return; end if;

  update public.client_errors
     set times = times + 1, last_at = now(), version = left(coalesce(p->>'version', ''), 20)
   where id = (select id from public.client_errors
                where user_id = uid and message = msg and page = pg and last_at > now() - interval '1 day'
                order by last_at desc limit 1);
  if found then return; end if;

  -- limite por pessoa, para um erro em laço não encher o banco
  if (select count(*) from public.client_errors where user_id = uid and created_at > now() - interval '1 hour') >= 20 then return; end if;
  delete from public.client_errors where last_at < now() - interval '30 days';

  insert into public.client_errors (user_id, kind, message, stack, page, version, device)
  values (uid, case when p->>'kind' = 'tela' then 'tela' else 'script' end,
          msg, left(coalesce(p->>'stack', ''), 3000), pg,
          left(coalesce(p->>'version', ''), 20), left(coalesce(p->>'device', ''), 60));
end $$;
revoke execute on function public.log_client_error(jsonb) from public, anon;
grant execute on function public.log_client_error(jsonb) to authenticated;

notify pgrst, 'reload schema';
