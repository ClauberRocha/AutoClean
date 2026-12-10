create unique index agendamentos_conta_id on public.agendamentos(user_id,id);

create table public.cobrancas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agendamento_id uuid not null unique,
  valor_servico numeric(10,2) not null check (valor_servico>0),
  taxa numeric(10,2) not null default 0 check (taxa>=0),
  desconto numeric(10,2) not null default 0 check (desconto>=0),
  valor_pago numeric(12,2) not null default 0 check (valor_pago>=0),
  total numeric(12,2) generated always as (valor_servico+taxa-desconto) stored,
  saldo numeric(12,2) generated always as (valor_servico+taxa-desconto-valor_pago) stored,
  status text generated always as (case
    when valor_servico+taxa-desconto=valor_pago then 'pago'
    when valor_pago>0 then 'parcial'
    else 'pendente'
  end) stored,
  updated_at timestamptz not null default clock_timestamp(),
  unique(user_id,id),
  foreign key(user_id,agendamento_id) references public.agendamentos(user_id,id) on delete cascade,
  check (valor_servico+taxa-desconto>=valor_pago)
);

create table public.recebimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cobranca_id uuid not null,
  operacao_id uuid not null,
  valor numeric(12,2) not null check (valor>0),
  forma text not null check (forma in ('pix','cartao','dinheiro','outro')),
  saldo_apos numeric(12,2) not null check (saldo_apos>=0),
  recebido_em timestamptz not null default clock_timestamp(),
  unique(user_id,operacao_id),
  foreign key(user_id,cobranca_id) references public.cobrancas(user_id,id) on delete cascade
);

alter table public.cobrancas enable row level security;
alter table public.recebimentos enable row level security;
revoke all on public.cobrancas,public.recebimentos from public,anon,authenticated;
grant select on public.cobrancas,public.recebimentos to authenticated;
grant all on public.cobrancas,public.recebimentos to service_role;
create policy cobranca_proprietario on public.cobrancas for select to authenticated using (user_id=(select auth.uid()));
create policy recebimento_proprietario on public.recebimentos for select to authenticated using (user_id=(select auth.uid()));
create index cobrancas_conta_status on public.cobrancas(user_id,status);
create index recebimentos_conta_cobranca_data on public.recebimentos(user_id,cobranca_id,recebido_em);

create function public.inicializar_cobranca_agendamento() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status in ('confirmado','concluido') and new.valor>0 then
    insert into public.cobrancas(user_id,agendamento_id,valor_servico)
    values(new.user_id,new.id,new.valor) on conflict(agendamento_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.inicializar_cobranca_agendamento() from public,anon,authenticated;

create trigger agendamento_inicializar_cobranca after insert or update of status,valor
on public.agendamentos for each row execute function public.inicializar_cobranca_agendamento();

insert into public.cobrancas(user_id,agendamento_id,valor_servico)
select user_id,id,valor from public.agendamentos
where status in ('confirmado','concluido') and valor>0
on conflict(agendamento_id) do nothing;

create function public.atualizar_recebimento(
  p_cobranca uuid,p_versao timestamptz,p_taxa numeric,p_desconto numeric,
  p_valor numeric,p_forma text,p_operacao uuid
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  conta uuid:=auth.uid();
  cobranca public.cobrancas;
  pedido public.agendamentos;
  anterior public.recebimentos;
  saldo_novo numeric;
  recibo uuid;
begin
  if conta is null then raise exception 'Acesso restrito.' using errcode='42501'; end if;

  -- Follow the booking-then-charge lock order used by the booking status trigger.
  select a.* into pedido from public.agendamentos a
  join public.cobrancas c on c.user_id=a.user_id and c.agendamento_id=a.id
  where c.id=p_cobranca and a.user_id=conta for update of a;
  if not found then raise exception 'Cobrança indisponível.' using errcode='42501'; end if;
  select * into strict cobranca from public.cobrancas where id=p_cobranca and user_id=conta for update;

  if p_operacao is not null then
    select * into anterior from public.recebimentos where user_id=conta and operacao_id=p_operacao;
    if found then
      if anterior.cobranca_id<>p_cobranca or anterior.valor is distinct from p_valor or anterior.forma is distinct from p_forma
      then raise exception 'Operação de recebimento inválida.' using errcode='22023'; end if;
      return anterior.id;
    end if;
  end if;
  if pedido.status not in ('confirmado','concluido') then
    raise exception 'O pedido está indisponível para recebimento.' using errcode='22023';
  end if;
  if p_versao is distinct from cobranca.updated_at then
    raise exception 'A cobrança foi alterada. Revise os valores.' using errcode='40001';
  end if;
  if p_taxa is null or p_desconto is null or p_taxa not between 0 and 99999999.99
     or p_desconto not between 0 and 99999999.99
     or p_taxa<>round(p_taxa,2) or p_desconto<>round(p_desconto,2)
     or (p_taxa>0 and not pedido.retirada_devolucao) then
    raise exception 'Confira a taxa e o desconto.' using errcode='22023';
  end if;
  saldo_novo:=cobranca.valor_servico+p_taxa-p_desconto-cobranca.valor_pago;
  if saldo_novo<0 then raise exception 'O total é menor que o valor já recebido.' using errcode='22023'; end if;
  if p_valor is not null and (p_valor not between 0.01 and saldo_novo or p_valor<>round(p_valor,2)
      or p_operacao is null or p_forma is null or p_forma not in ('pix','cartao','dinheiro','outro')) then
    raise exception 'Confira o valor e a forma de recebimento.' using errcode='22023';
  end if;

  update public.cobrancas set taxa=p_taxa,desconto=p_desconto,
    valor_pago=valor_pago+coalesce(p_valor,0),updated_at=clock_timestamp() where id=p_cobranca;
  if p_valor is not null then
    insert into public.recebimentos(user_id,cobranca_id,operacao_id,valor,forma,saldo_apos)
    values(conta,p_cobranca,p_operacao,p_valor,p_forma,saldo_novo-p_valor) returning id into recibo;
  end if;
  return recibo;
end $$;
revoke all on function public.atualizar_recebimento(uuid,timestamptz,numeric,numeric,numeric,text,uuid) from public,anon;
grant execute on function public.atualizar_recebimento(uuid,timestamptz,numeric,numeric,numeric,text,uuid) to authenticated;
