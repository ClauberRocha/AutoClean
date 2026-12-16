create table if not exists public.lavadores (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null, telefone text not null, comissao numeric(10,2) not null default 0 check (comissao between 0 and 100),
  ativo boolean not null default true, created_at timestamptz not null default now()
);
alter table public.lavadores enable row level security;
grant select,insert,update,delete on public.lavadores to authenticated;
drop policy if exists lavadores_proprios on public.lavadores;
create policy lavadores_proprios on public.lavadores for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
