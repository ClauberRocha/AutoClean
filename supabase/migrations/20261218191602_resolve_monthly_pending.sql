-- Manter o histórico de encerramento mesmo quando não há lavagem.
alter table public.pendencias_assinatura
  add column encerrada_em timestamptz,
  add column desfecho text check (desfecho in ('agendada','descartada')),
  add column agendamento_id uuid references public.agendamentos(id) on delete set null;

-- A exceção de expediente do atendimento manual também vale para a reposição.
-- Os cálculos de duração, transporte e a verificação de vaga permanecem ativos.
CREATE OR REPLACE FUNCTION public.agenda_horario()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  duracao int;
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

  if new.plano_id is not null and new.confirmacao_origem is distinct from 'atendimento_manual' then
    perform expediente.validar(new.user_id,new.inicio,new.fim-new.inicio,false);
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.agenda_calcular_transporte()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.reserva_inicio := new.inicio;
  new.reserva_fim := new.fim;
  if new.retirada_devolucao then
    new.reserva_inicio := new.inicio - interval '30 minutes';
    new.reserva_fim := new.fim + interval '30 minutes';
    if new.plano_id is not null and new.confirmacao_origem is distinct from 'atendimento_manual' then
      perform expediente.validar(new.user_id,new.inicio,new.fim-new.inicio,true);
    end if;
  end if;
  return new;
end $function$;

-- A mudança manual de horário não deve deslocar a cobrança para outro ciclo.
create function expediente.preservar_ciclo_cobrado() returns trigger
language plpgsql set search_path='' as $$
begin
  new.ciclo_mensal := coalesce(old.ciclo_mensal,old.inicio_original,old.inicio);
  return new;
end $$;
revoke all on function expediente.preservar_ciclo_cobrado() from public,anon,authenticated;
create trigger preservar_ciclo_cobrado before update of inicio on public.agendamentos
  for each row when (old.assinatura_id is not null and old.valor>0
    and new.assinatura_id=old.assinatura_id and new.inicio is distinct from old.inicio)
  execute function expediente.preservar_ciclo_cobrado();

create function public.resolver_pendencia_mensal(
  p_id uuid, p_acao text, p_inicio timestamptz default null,
  p_placa text default null, p_modelo text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  pend public.pendencias_assinatura;
  contrato public.assinaturas;
  modelo public.agendamentos;
  novo uuid;
  valor_ciclo numeric := 0;
begin
  select p.* into pend from public.pendencias_assinatura p
    join public.assinaturas a on a.id=p.assinatura_id
    where p.id=p_id and a.user_id=auth.uid() and p.encerrada_em is null
    for update of p;
  if not found then
    raise exception 'Pendência indisponível ou já encerrada.' using errcode='P0002';
  end if;
  if p_acao='descartar' then
    update public.pendencias_assinatura set encerrada_em=now(),desfecho='descartada' where id=p_id;
    return null;
  end if;
  if p_acao is distinct from 'agendar' or p_inicio is null or not isfinite(p_inicio)
     or p_inicio<=now() or p_placa is null or p_placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then
    raise exception 'Confira a placa e o horário.' using errcode='22023';
  end if;

  select * into strict contrato from public.assinaturas
    where id=pend.assinatura_id and user_id=auth.uid() for update;
  select * into modelo from public.agendamentos
    where assinatura_id=contrato.id and user_id=contrato.user_id
    order by inicio desc, id desc limit 1;
  if not found then
    raise exception 'Esta assinatura não possui agendamento para usar como modelo.' using errcode='22023';
  end if;
  if modelo.retirada_devolucao and p_inicio-interval '30 min'<=now() then
    raise exception 'Reserve 30 minutos para a retirada.' using errcode='22023';
  end if;
  -- Se todo o ciclo ficou pendente, lançar a mensalidade só na primeira reposição.
  if not exists(select from public.agendamentos a where a.assinatura_id=contrato.id
      and a.user_id=contrato.user_id and a.valor>0
      and (a.ciclo_mensal=pend.ciclo_mensal
           or (a.ciclo_mensal is null and coalesce(a.inicio_original,a.inicio)=pend.ciclo_mensal))) then
    valor_ciclo:=contrato.valor;
  end if;
  insert into public.agendamentos(
    user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,telefone,cliente_documento,
    endereco,placa_veiculo,modelo_veiculo,retirada_devolucao,endereco_devolucao,
    aceita_conclusao_whatsapp,inicio,status,valor,confirmacao_origem,confirmado_em,ciclo_mensal)
  values(
    contrato.user_id,modelo.servico_id,modelo.bairro_id,contrato.plano_id,contrato.id,
    contrato.cliente,contrato.telefone,modelo.cliente_documento,modelo.endereco,
    p_placa,nullif(upper(trim(p_modelo)),''),modelo.retirada_devolucao,modelo.endereco_devolucao,
    modelo.aceita_conclusao_whatsapp,p_inicio,'confirmado',valor_ciclo,'atendimento_manual',now(),pend.ciclo_mensal)
  returning id into novo;
  update public.pendencias_assinatura set encerrada_em=now(),desfecho='agendada',agendamento_id=novo
    where id=p_id;
  return novo;
end $$;
revoke all on function public.resolver_pendencia_mensal(uuid,text,timestamptz,text,text) from public,anon;
grant execute on function public.resolver_pendencia_mensal(uuid,text,timestamptz,text,text) to authenticated;
