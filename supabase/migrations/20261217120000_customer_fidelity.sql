-- Cadastro unificado de clientes por estabelecimento.
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 120),
  documento text,
  telefone text not null check (telefone ~ '^[0-9]{10,13}$'),
  endereco text,
  primeiro_atendimento timestamptz not null default now(),
  ultimo_atendimento timestamptz,
  total_lavagens integer not null default 0 check (total_lavagens >= 0),
  total_gasto numeric(12,2) not null default 0 check (total_gasto >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.clientes enable row level security;
revoke all on public.clientes from anon;
grant select,insert,update,delete on public.clientes to authenticated;
drop policy if exists clientes_proprios on public.clientes;
create policy clientes_proprios on public.clientes for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create unique index if not exists clientes_user_documento on public.clientes(user_id,documento) where documento is not null and documento<>'';
create unique index if not exists clientes_user_telefone on public.clientes(user_id,telefone);
alter table public.agendamentos add column if not exists cliente_id uuid references public.clientes(id) on delete set null;
create index if not exists agendamentos_cliente_id on public.agendamentos(user_id,cliente_id);

create or replace function public.vincular_cliente_agendamento() returns trigger language plpgsql security definer set search_path=public as $$
declare found_id uuid;
begin
  select id into found_id from public.clientes where user_id=new.user_id and ((nullif(new.cliente_documento,'') is not null and documento=nullif(new.cliente_documento,'')) or telefone=new.telefone) order by (documento=nullif(new.cliente_documento,'')) desc limit 1;
  if found_id is null then
    insert into public.clientes(user_id,nome,documento,telefone,endereco,ultimo_atendimento) values(new.user_id,new.cliente,nullif(new.cliente_documento,''),new.telefone,new.endereco,new.inicio) returning id into found_id;
  else
    update public.clientes set nome=new.cliente,documento=coalesce(nullif(new.cliente_documento,''),documento),telefone=new.telefone,endereco=new.endereco,ultimo_atendimento=new.inicio,updated_at=now() where id=found_id;
  end if;
  new.cliente_id:=found_id;
  return new;
end $$;
drop trigger if exists agendamento_vincular_cliente on public.agendamentos;
create trigger agendamento_vincular_cliente before insert on public.agendamentos for each row execute function public.vincular_cliente_agendamento();

create or replace function public.atualizar_historico_cliente() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.cliente_id is not null and new.status='concluido' and (tg_op='INSERT' or old.status is distinct from 'concluido') then
    update public.clientes set total_lavagens=total_lavagens+1,total_gasto=total_gasto+coalesce(new.valor,0),ultimo_atendimento=coalesce(new.conclusao_real,new.fim,new.inicio),updated_at=now() where id=new.cliente_id;
  end if;
  return new;
end $$;
drop trigger if exists agendamento_historico_cliente on public.agendamentos;
create trigger agendamento_historico_cliente after insert or update of status on public.agendamentos for each row execute function public.atualizar_historico_cliente();

