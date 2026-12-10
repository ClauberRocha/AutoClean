set local search_path=public,extensions;

alter table public.agendamentos
  add column retirada_devolucao boolean not null default false,
  add column endereco_devolucao text,
  add column reserva_inicio timestamptz,
  add column reserva_fim timestamptz;

update public.agendamentos set reserva_inicio=inicio,reserva_fim=fim;

alter table public.agendamentos
  alter column reserva_inicio set not null,
  alter column reserva_fim set not null,
  add constraint agenda_transporte_endereco check (
    endereco_devolucao is null or (retirada_devolucao and length(trim(endereco_devolucao)) between 5 and 240)
  ),
  add constraint agenda_reserva_intervalo check (reserva_inicio<=inicio and reserva_fim>=fim),
  drop constraint agenda_horario_ocupado,
  add constraint agenda_horario_ocupado exclude using gist
    (user_id with =, vaga_agenda with =, tstzrange(reserva_inicio,reserva_fim,'[)') with &&)
    where (status<>'cancelado');

create function public.agenda_calcular_transporte() returns trigger
language plpgsql set search_path='' as $$
begin
  new.reserva_inicio := new.inicio;
  new.reserva_fim := new.fim;
  if new.retirada_devolucao then
    new.reserva_inicio := new.inicio - interval '30 minutes';
    new.reserva_fim := new.fim + interval '30 minutes';
    if (new.reserva_inicio at time zone 'America/Fortaleza')::time < time '08:00'
      or (new.fim-new.inicio<=interval '10 hours'
        and (new.reserva_fim at time zone 'America/Fortaleza')::time>time '18:00')
    then raise exclusion_violation using message='Não há tempo para retirada e devolução dentro do expediente.'; end if;
  end if;
  return new;
end $$;

create trigger agenda_transporte before insert or update of inicio,fim,servico_id,retirada_devolucao,reserva_inicio,reserva_fim
on public.agendamentos for each row execute function public.agenda_calcular_transporte();

create or replace function public.atribuir_vaga_agenda() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.status='cancelado' then
    new.vaga_agenda := null;
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,1));
  select vaga into new.vaga_agenda
  from generate_series(1,2) as vagas(vaga)
  where not exists (
    select 1 from public.agendamentos a
    where a.user_id=new.user_id and a.id<>new.id
      and a.status<>'cancelado' and a.vaga_agenda=vaga
      and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(new.reserva_inicio,new.reserva_fim,'[)')
  )
  order by (vaga is distinct from new.vaga_agenda),vaga
  limit 1;
  if new.vaga_agenda is null then
    raise exclusion_violation using message='As duas vagas estão ocupadas neste horário.';
  end if;
  return new;
end $$;

drop trigger agenda_vaga on public.agendamentos;
create trigger agenda_vaga before insert or update of user_id,inicio,fim,servico_id,status,vaga_agenda,retirada_devolucao,reserva_inicio,reserva_fim
on public.agendamentos for each row execute function public.atribuir_vaga_agenda();

create or replace function public.bloquear_solicitacao_em_horario_confirmado() returns trigger
language plpgsql set search_path='' as $$
begin
  -- agenda_horario, agenda_transporte and agenda_vaga run first and calculate the interval under the agenda lock.
  if new.status='pendente' and exists (
    select 1 from public.agendamentos a
    where a.user_id=new.user_id and a.id<>new.id and a.status in ('confirmado','concluido')
      and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(new.reserva_inicio,new.reserva_fim,'[)')
  ) then
    raise exclusion_violation using message='Já existe um atendimento confirmado neste horário.';
  end if;
  return new;
end $$;

drop trigger agenda_validar_confirmado on public.agendamentos;
create trigger agenda_validar_confirmado before insert or update of inicio,fim,servico_id,retirada_devolucao,reserva_inicio,reserva_fim
on public.agendamentos for each row execute function public.bloquear_solicitacao_em_horario_confirmado();

create function public.horarios_disponiveis(p_slug text,p_servico uuid,p_data date,p_dias integer,p_transporte boolean)
returns table(inicio timestamptz)
language sql stable security definer set search_path='' as $$
  with candidatos as (
    select n.user_id,s.minutos,
      (p_data+d.dia+time '08:00'+make_interval(mins=>h.minutos)) at time zone 'America/Fortaleza' as inicio
    from public.negocios n
    join public.servicos s on s.user_id=n.user_id and s.id=p_servico and s.ativo
    cross join generate_series(0,least(greatest(coalesce(p_dias,1),1),31)-1) d(dia)
    cross join generate_series(0,585,15) h(minutos)
    where n.slug=p_slug and p_data between (now() at time zone 'America/Fortaleza')::date
      and (now() at time zone 'America/Fortaleza')::date+90
      and (not coalesce(p_transporte,false) or h.minutos>=30)
      and (s.minutos>600 or h.minutos+s.minutos+case when p_transporte then 30 else 0 end<=600)
  )
  select c.inicio from candidatos c
  cross join lateral (
    select coalesce(bool_or(a.status in ('confirmado','concluido')),false) as confirmado,
      count(distinct a.vaga_agenda) as vagas_ocupadas
    from public.agendamentos a
    where a.user_id=c.user_id and a.status<>'cancelado'
      and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(
        c.inicio-case when p_transporte then interval '30 minutes' else interval '0 minutes' end,
        c.inicio+make_interval(mins=>c.minutos)+case when p_transporte then interval '30 minutes' else interval '0 minutes' end,'[)')
  ) ocupacao
  where c.inicio-case when p_transporte then interval '30 minutes' else interval '0 minutes' end>now() and c.inicio<=now()+interval '90 days'
    and not ocupacao.confirmado and ocupacao.vagas_ocupadas<2
  order by c.inicio
$$;

create or replace function public.horarios_disponiveis(p_slug text,p_servico uuid,p_data date,p_dias integer)
returns table(inicio timestamptz)
language sql stable set search_path='' as $$
  select * from public.horarios_disponiveis(p_slug,p_servico,p_data,p_dias,false)
$$;

create function public.dias_disponiveis(p_slug text,p_servico uuid,p_data date,p_dias integer,p_transporte boolean)
returns table(dia date)
language sql stable set search_path='' as $$
  select distinct (h.inicio at time zone 'America/Fortaleza')::date
  from public.horarios_disponiveis(p_slug,p_servico,p_data,p_dias,p_transporte) h
$$;

revoke all on function public.horarios_disponiveis(text,uuid,date,integer,boolean),public.dias_disponiveis(text,uuid,date,integer,boolean) from public;
grant execute on function public.horarios_disponiveis(text,uuid,date,integer,boolean),public.dias_disponiveis(text,uuid,date,integer,boolean) to anon,authenticated;

create function public.solicitar_lavagem_com_comprovante(
  p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,
  p_endereco text,p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean,
  p_transporte boolean,p_endereco_devolucao text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare comprovante jsonb; retirada timestamptz; devolucao timestamptz;
begin
  comprovante := public.solicitar_lavagem_com_comprovante(
    p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio,p_whatsapp,p_confirmacao_whatsapp
  );
  if coalesce(p_transporte,false) then
    if p_inicio<=now()+interval '30 minutes' then
      raise exclusion_violation using message='O horário da retirada já passou.';
    end if;
    update public.agendamentos
    set retirada_devolucao=true,endereco_devolucao=nullif(trim(p_endereco_devolucao),'')
    where id=(comprovante->>'id')::uuid
    returning reserva_inicio,reserva_fim into retirada,devolucao;
    comprovante:=comprovante || jsonb_build_object('retirada',retirada,'devolucao',devolucao);
  end if;
  return comprovante;
end $$;

revoke all on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text) from public;
grant execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text) to anon,authenticated;

create or replace function public.confirmar_agendamento(p_id uuid) returns void
language plpgsql set search_path='' as $$
declare
  pedido public.agendamentos;
  plano public.planos;
  assinatura uuid;
  i int;
begin
  select * into strict pedido from public.agendamentos where id=p_id and user_id=auth.uid() for update;
  if pedido.status <> 'pendente' or pedido.reserva_inicio <= now() then
    raise exception 'Escolha um pedido pendente com data futura.' using errcode='22023';
  end if;
  if pedido.plano_id is not null then
    select * into strict plano from public.planos where user_id=pedido.user_id and id=pedido.plano_id and ativo;
    insert into public.assinaturas(user_id,plano_id,cliente,telefone,inicio_ciclo,lavagens,valor)
    values(pedido.user_id,plano.id,pedido.cliente,pedido.telefone,pedido.inicio,plano.lavagens,pedido.valor)
    returning id into assinatura;
    for i in 1..plano.lavagens-1 loop
      insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,telefone,endereco,retirada_devolucao,endereco_devolucao,inicio,status,valor)
      values(pedido.user_id,pedido.servico_id,pedido.bairro_id,plano.id,assinatura,pedido.cliente,pedido.telefone,
        pedido.endereco,pedido.retirada_devolucao,pedido.endereco_devolucao,pedido.inicio+make_interval(days=>i*least(7,28/plano.lavagens)),'confirmado',0);
    end loop;
  end if;
  update public.agendamentos set status='confirmado', assinatura_id=assinatura where id=p_id;
end $$;

create or replace function public.renovar_assinatura(p_id uuid) returns void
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
    insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,telefone,endereco,retirada_devolucao,endereco_devolucao,inicio,status,valor)
    values(contrato.user_id,modelo.servico_id,modelo.bairro_id,contrato.plano_id,contrato.id,contrato.cliente,contrato.telefone,
      modelo.endereco,modelo.retirada_devolucao,modelo.endereco_devolucao,proximo+make_interval(days=>i*least(7,28/contrato.lavagens)),'confirmado',case when i=0 then contrato.valor else 0 end);
  end loop;
  update public.assinaturas set inicio_ciclo=proximo where id=p_id;
end $$;
