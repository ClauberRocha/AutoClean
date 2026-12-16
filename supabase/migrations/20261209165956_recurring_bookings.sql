create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions;

create table public.assinaturas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  plano_id uuid not null,
  cliente text not null,
  telefone text not null,
  inicio_ciclo timestamptz not null,
  lavagens int not null check (lavagens between 1 and 12),
  valor numeric(10,2) not null check (valor > 0),
  status text not null default 'ativa' check (status in ('ativa','encerrada')),
  updated_at timestamptz not null default now(),
  unique(user_id,id),
  foreign key(user_id,plano_id) references public.planos(user_id,id)
);
alter table public.assinaturas enable row level security;
revoke all on public.assinaturas from anon;
grant select, insert, update, delete on public.assinaturas to authenticated;
grant all on public.assinaturas to service_role;
create policy assinaturas_proprias on public.assinaturas for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create index assinaturas_status on public.assinaturas(user_id,status,inicio_ciclo);
create trigger tg_set_updated_at before update on public.assinaturas
for each row execute function public.tg_set_updated_at();

alter table public.agendamentos
  add column assinatura_id uuid,
  add column fim timestamptz,
  add constraint agenda_assinatura foreign key(user_id,assinatura_id) references public.assinaturas(user_id,id);
create index agenda_assinatura_idx on public.agendamentos(user_id,assinatura_id,inicio) where assinatura_id is not null;

update public.agendamentos a set fim = a.inicio + make_interval(mins => s.minutos)
from public.servicos s where s.id=a.servico_id and s.user_id=a.user_id;
alter table public.agendamentos alter column fim set not null;
alter table public.agendamentos add check (fim > inicio);
alter table public.agendamentos add constraint agenda_horario_ocupado exclude using gist
  (user_id with =, tstzrange(inicio,fim,'[)') with &&)
  where (status in ('confirmado','concluido'));

create function public.agenda_horario() returns trigger
language plpgsql set search_path='' as $$
declare duracao int;
begin
  if tg_op = 'INSERT' then
    select minutos into strict duracao from public.servicos where user_id=new.user_id and id=new.servico_id;
    new.fim := new.inicio + make_interval(mins=>duracao);
  elsif new.inicio is distinct from old.inicio or new.servico_id is distinct from old.servico_id then
    select minutos into strict duracao from public.servicos where user_id=new.user_id and id=new.servico_id;
    new.fim := new.inicio + make_interval(mins=>duracao);
  else
    new.fim := old.fim;
  end if;
  if (new.inicio at time zone 'America/Fortaleza')::time < time '08:00'
    or (new.fim at time zone 'America/Fortaleza')::time > time '18:00'
    or (new.fim at time zone 'America/Fortaleza')::date <> (new.inicio at time zone 'America/Fortaleza')::date
  then raise exception 'Atendimento fora do expediente.' using errcode='22023';
  end if;
  return n…7927 tokens truncated…old text-primary-foreground transition duration-200 hover:brightness-110 active:scale-[0.98] disabled:opacity-50; }
  .secondary { @apply bg-muted text-foreground; }
  .field { @apply mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-input bg-card px-3 py-2 text-base text-foreground; }
  .label { @apply block text-sm font-semibold; }
  .heading { @apply text-3xl sm:text-4xl; }
}
