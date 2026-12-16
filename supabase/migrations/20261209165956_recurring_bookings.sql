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
  return new;
end $$;
create trigger agenda_horario before insert or update of inicio,servico_id,fim on public.agendamentos
for each row execute function public.agenda_horario();

create function public.confirmar_agendamento(p_id uuid) returns void
language plpgsql set search_path='' as $$
declare
  pedido public.agendamentos;
  plano public.planos;
  assinatura uuid;
  i int;
begin
  select * into strict pedido from public.agendamentos where id=p_id and user_id=auth.uid() for update;
  if pedido.status <> 'pendente' or pedido.inicio <= now() then
    raise exception 'Escolha um pedido pendente com data futura.' using errcode='22023';
  end if;
  if pedido.plano_id is not null then
    select * into strict plano from public.planos where user_id=pedido.user_id and id=pedido.plano_id and ativo;
    insert into public.assinaturas(user_id,plano_id,cliente,telefone,inicio_ciclo,lavagens,valor)
    values(pedido.user_id,plano.id,pedido.cliente,pedido.telefone,pedido.inicio,plano.lavagens,pedido.valor)
    returning id into assinatura;
    for i in 1..plano.lavagens-1 loop
      insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,telefone,endereco,inicio,status,valor)
      values(pedido.user_id,pedido.servico_id,pedido.bairro_id,plano.id,assinatura,pedido.cliente,pedido.telefone,
        pedido.endereco,pedido.inicio+make_interval(days=>i*least(7,28/plano.lavagens)),'confirmado',0);
    end loop;
  end if;
  update public.agendamentos set status='confirmado', assinatura_id=assinatura where id=p_id;
end $$;

create function public.renovar_assinatura(p_id uuid) returns void
language plpgsql set search_path='' as $$
declare
  contrato public.assinaturas;
  modelo public.agendamentos;
  proximo timestamptz;
  i int;
begin
  select * into strict contrato from public.assinaturas where id=p_id and user_id=auth.uid() for update;
  if contrato.status <> 'ativa' or contrato.inicio_ciclo > now() then
    raise exception 'Assinatura indisponível para renovação.' using errcode='22023';
  end if;
  proximo := ((contrato.inicio_ciclo at time zone 'America/Fortaleza') + interval '1 month') at time zone 'America/Fortaleza';
  if proximo <= now() then raise exception 'Ciclo vencido. Solicite novo agendamento.' using errcode='22023'; end if;
  select * into strict modelo from public.agendamentos where user_id=contrato.user_id and assinatura_id=p_id order by inicio limit 1;
  for i in 0..contrato.lavagens-1 loop
    insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,telefone,endereco,inicio,status,valor)
    values(contrato.user_id,modelo.servico_id,modelo.bairro_id,contrato.plano_id,contrato.id,contrato.cliente,contrato.telefone,
      modelo.endereco,proximo+make_interval(days=>i*least(7,28/contrato.lavagens)),'confirmado',case when i=0 then contrato.valor else 0 end);
  end loop;
  update public.assinaturas set inicio_ciclo=proximo where id=p_id;
end $$;

revoke all on function public.confirmar_agendamento(uuid),public.renovar_assinatura(uuid) from public,anon;
grant execute on function public.confirmar_agendamento(uuid),public.renovar_assinatura(uuid) to authenticated;

