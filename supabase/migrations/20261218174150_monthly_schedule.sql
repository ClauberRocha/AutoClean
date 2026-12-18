-- A página pública usa horarios-publicos com service_role.
drop policy leitura_publica on public.horarios_funcionamento;
revoke select on public.horarios_funcionamento from anon;
drop function expediente.tem_negocio(uuid);

alter table public.agendamentos add column inicio_original timestamptz,
  add column ciclo_mensal timestamptz;

create table public.pendencias_assinatura (
  id uuid primary key default gen_random_uuid(),
  assinatura_id uuid not null references public.assinaturas(id) on delete cascade,
  inicio_original timestamptz not null,
  ciclo_mensal timestamptz not null,
  motivo text not null default 'Lavagem pendente de agendamento',
  unique(assinatura_id,ciclo_mensal,inicio_original)
);
alter table public.pendencias_assinatura enable row level security;
revoke all on public.pendencias_assinatura from public, anon, authenticated;
grant select on public.pendencias_assinatura to authenticated;
create policy dono on public.pendencias_assinatura for select to authenticated
using (exists (select from public.assinaturas a where a.id=assinatura_id and a.user_id=(select auth.uid())));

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

  if new.plano_id is not null then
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
    if new.plano_id is not null then
      perform expediente.validar(new.user_id,new.inicio,new.fim-new.inicio,true);
    end if;
  end if;
  return new;
end $function$;

-- A primeira lavagem da contratação é o próprio pedido já reservado.
-- Na renovação, a primeira lavagem com vaga recebe a cobrança do ciclo.
create function expediente.gerar_lavagens(
  contrato public.assinaturas, modelo public.agendamentos, ciclo timestamptz,
  primeira integer, origem text
) returns void language plpgsql set search_path='' as $$
declare
  fuso text;
  duracao interval;
  margem interval := case when modelo.retirada_devolucao then interval '30 min' else interval '0' end;
  capacidade integer;
  previsto timestamp;
  original timestamptz;
  escolhido timestamptz;
  cobrar numeric := case when primeira=0 then contrato.valor else 0 end;
begin
  select n.fuso_horario, make_interval(mins=>s.minutos) into strict fuso,duracao
    from public.negocios n join public.servicos s on s.user_id=n.user_id
    where n.user_id=contrato.user_id and s.id=modelo.servico_id;
  perform pg_advisory_xact_lock(hashtextextended(contrato.user_id::text,1));
  select greatest(count(*)::int,1) into capacidade
    from public.lavadores where user_id=contrato.user_id and ativo;

  for i in primeira..contrato.lavagens-1 loop
    previsto := (ciclo at time zone fuso) + make_interval(days=>i*least(7,28/contrato.lavagens));
    original := previsto at time zone fuso;
    escolhido := null;
    for d in 0..7 loop
      -- Mesmo horário, depois os posteriores em ordem crescente, por fim os anteriores.
      with locais as (
        select x.hora from expediente.periodos(contrato.user_id,previsto::date+d,modelo.retirada_devolucao) p
        cross join lateral (
          select generate_series(p.primeiro,p.limite-duracao,interval '15 minutes') as hora
          union all
          select previsto+make_interval(days=>d)
          where previsto+make_interval(days=>d) between p.primeiro and p.limite-duracao
        ) x
      ), candidatos as (
        select hora,hora at time zone fuso as inicio from locais
      )
      select c.inicio into escolhido from candidatos c
      where c.inicio-margem>now()
        and exists (
          select from generate_series(1,capacidade) v(vaga)
          where not exists (
            select from public.agendamentos a
            where a.user_id=contrato.user_id and a.status<>'cancelado'
              and (a.vaga_agenda=v.vaga or a.assinatura_id=contrato.id)
              and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') &&
                  tstzrange(c.inicio-margem,c.inicio+duracao+margem,'[)')
          )
        )
      order by c.hora::time < previsto::time,
        abs(extract(epoch from (c.hora-(previsto+make_interval(days=>d)))))
      limit 1;
      exit when escolhido is not null;
    end loop;
    if escolhido is null then
      insert into public.pendencias_assinatura(assinatura_id,inicio_original,ciclo_mensal)
        values(contrato.id,original,ciclo);
      continue;
    end if;
    insert into public.agendamentos(
      user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,cliente_documento,telefone,
      endereco,placa_veiculo,modelo_veiculo,retirada_devolucao,endereco_devolucao,
      aceita_conclusao_whatsapp,inicio,status,valor,confirmacao_origem,confirmado_em,
      inicio_original,ciclo_mensal)
    values(
      contrato.user_id,modelo.servico_id,modelo.bairro_id,contrato.plano_id,contrato.id,
      contrato.cliente,modelo.cliente_documento,contrato.telefone,modelo.endereco,
      modelo.placa_veiculo,modelo.modelo_veiculo,modelo.retirada_devolucao,modelo.endereco_devolucao,
      modelo.aceita_conclusao_whatsapp,escolhido,'confirmado',cobrar,origem,clock_timestamp(),
      case when escolhido<>original then original end,ciclo);
    cobrar := 0;
  end loop;
end $$;
revoke all on function expediente.gerar_lavagens(public.assinaturas,public.agendamentos,timestamptz,integer,text)
  from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.confirmar_agendamento_interno(p_id uuid, p_origem text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare pedido public.agendamentos; plano public.planos; assinatura uuid; contrato public.assinaturas;
begin
  if p_origem not in ('automatica','manual','atendimento_manual') then
    raise exception 'Origem de confirmação inválida.' using errcode='22023';
  end if;
  select * into strict pedido from public.agendamentos
   where id=p_id and status='pendente' and reserva_inicio>now() for update;
  if pedido.plano_id is not null then
    select * into strict plano from public.planos
     where id=pedido.plano_id and user_id=pedido.user_id and ativo;
    insert into public.assinaturas(user_id,plano_id,cliente,telefone,inicio_ciclo,lavagens,valor)
    values(pedido.user_id,plano.id,pedido.cliente,pedido.telefone,pedido.inicio,plano.lavagens,pedido.valor)
    returning * into contrato;
    assinatura := contrato.id;
    perform expediente.gerar_lavagens(contrato,pedido,pedido.inicio,1,p_origem);
  end if;
  update public.agendamentos set status='confirmado',assinatura_id=assinatura,confirmacao_origem=p_origem,confirmado_em=clock_timestamp() where id=p_id;
end
$function$
;

CREATE OR REPLACE FUNCTION public.renovar_assinatura(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare contrato public.assinaturas; modelo public.agendamentos; proximo timestamptz; fuso text;
begin
 select * into strict contrato from public.assinaturas where id=p_id and user_id=auth.uid() for update;
 if contrato.status<>'ativa' then raise exception 'Assinatura indisponível para renovação.' using errcode='22023'; end if;
 select fuso_horario into strict fuso from public.negocios where user_id=contrato.user_id;
 proximo:=greatest(((contrato.inicio_ciclo at time zone fuso)+interval '1 month') at time zone fuso,
                   date_trunc('minute',now())+interval '16 minutes');
 select * into strict modelo from public.agendamentos where user_id=contrato.user_id and assinatura_id=p_id order by inicio limit 1;
 perform expediente.gerar_lavagens(contrato,modelo,proximo,0,'manual');
 update public.assinaturas set inicio_ciclo=proximo where id=p_id and user_id=auth.uid();
end
$function$
;
