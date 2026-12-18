alter table public.negocios
  add column fuso_horario text not null default 'America/Fortaleza';

create table public.horarios_funcionamento (
  user_id uuid references auth.users(id) on delete cascade,
  dia_semana smallint check (dia_semana between 0 and 6),
  aberto boolean not null default true,
  abre_1 time, fecha_1 time, abre_2 time, fecha_2 time,
  primary key (user_id, dia_semana),
  check (not aberto or (abre_1 is not null and fecha_1 is not null and fecha_1 > abre_1)),
  check ((abre_2 is null and fecha_2 is null) or
         (abre_2 is not null and fecha_2 is not null and fecha_1 is not null
          and abre_2 >= fecha_1 and fecha_2 > abre_2))
);

alter table public.horarios_funcionamento enable row level security;
revoke all on public.horarios_funcionamento from public, anon, authenticated;
grant select on public.horarios_funcionamento to anon, authenticated;
grant insert, update, delete on public.horarios_funcionamento to authenticated;

create policy proprietario on public.horarios_funcionamento for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- negocios restringe SELECT ao dono. Expor apenas a existência para a política.
create schema expediente;
grant usage on schema expediente to authenticated, service_role;
create function expediente.tem_negocio(dono uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.negocios where user_id = dono);
$$;
revoke all on function expediente.tem_negocio(uuid) from public;
grant execute on function expediente.tem_negocio(uuid) to anon, authenticated;

create policy leitura_publica on public.horarios_funcionamento for select to anon, authenticated
  using (expediente.tem_negocio(user_id));

create function expediente.inicializar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.horarios_funcionamento(user_id, dia_semana, abre_1, fecha_1)
    select new.user_id, d, time '08:00', time '18:00' from generate_series(0,6) d
    on conflict do nothing;
  return new;
end;
$$;
revoke all on function expediente.inicializar() from public, anon, authenticated;
create trigger inicializar_horarios after insert on public.negocios
  for each row execute function expediente.inicializar();

insert into public.horarios_funcionamento(user_id, dia_semana, abre_1, fecha_1)
  select n.user_id, d, time '08:00', time '18:00'
  from public.negocios n cross join generate_series(0,6) d
  on conflict do nothing;

-- Limites locais completos, já descontando retirada e devolução.
create function expediente.periodos(dono uuid, dia date, transporte boolean)
returns table (primeiro timestamp, limite timestamp)
language sql stable set search_path = '' as $$
  select (dia + p.abre) + m.margem, (dia + p.fecha) - m.margem
  from public.horarios_funcionamento h
  cross join lateral (values (h.abre_1,h.fecha_1), (h.abre_2,h.fecha_2)) p(abre,fecha)
  cross join (select case when transporte then interval '30 minutes' else interval '0' end margem) m
  where h.user_id = dono and h.dia_semana = extract(dow from dia)
    and h.aberto and p.abre is not null;
$$;

create function expediente.validar(dono uuid, inicio timestamptz, duracao interval, transporte boolean)
returns void language plpgsql stable set search_path = '' as $$
declare
  local_inicio timestamp;
  cabe boolean;
begin
  select inicio at time zone n.fuso_horario into local_inicio
    from public.negocios n where n.user_id = dono;
  select bool_or(local_inicio >= p.primeiro and local_inicio + duracao <= p.limite)
    into cabe from expediente.periodos(dono, local_inicio::date, transporte) p;
  if cabe is null then
    raise exception 'Estabelecimento fechado neste dia.' using errcode='22023', hint='FECHADO';
  elsif not cabe then
    raise exception 'Atendimento fora do expediente.' using errcode='22023', hint='FORA_HORARIO';
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.agenda_horario()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  duracao int;
  inicio_local timestamp;
  fim_local timestamp;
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

  if new.plano_id is null then
    return new;
  end if;

  -- Preservar a regra anterior para planos.
  inicio_local := new.inicio at time zone 'America/Fortaleza';
  fim_local := new.fim at time zone 'America/Fortaleza';
  if inicio_local::time < time '08:00' or inicio_local::time >= time '18:00'
    or (new.fim - new.inicio <= interval '10 hours'
        and (fim_local::date <> inicio_local::date or fim_local::time > time '18:00'))
  then raise exception 'Atendimento fora do expediente.' using errcode='22023';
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
    if new.plano_id is null then
      return new;
    end if;
    if (new.reserva_inicio at time zone 'America/Fortaleza')::time < time '08:00'
      or (new.fim-new.inicio<=interval '10 hours'
        and (new.reserva_fim at time zone 'America/Fortaleza')::time>time '18:00')
    then raise exclusion_violation using message='Não há tempo para retirada e devolução dentro do expediente.'; end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.horarios_disponiveis(p_slug text, p_servico uuid, p_data date, p_dias integer, p_transporte boolean)
 RETURNS TABLE(inicio timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
with candidatos as (
  select n.user_id, s.minutos, g.inicio_local at time zone n.fuso_horario as inicio
  from public.negocios n
  join public.servicos s on s.user_id=n.user_id and s.id=p_servico and s.ativo
  cross join generate_series(0,least(greatest(coalesce(p_dias,1),1),31)-1) dias(dia)
  cross join lateral expediente.periodos(n.user_id,p_data+dias.dia,p_transporte) p
  cross join lateral generate_series(p.primeiro, p.limite - make_interval(mins=>s.minutos),
                                     interval '15 minutes') g(inicio_local)
  where n.slug=p_slug
    and p_data between (now() at time zone n.fuso_horario)::date
                   and (now() at time zone n.fuso_horario)::date+90
)
select c.inicio from candidatos c
cross join lateral (select greatest(count(*) filter (where l.ativo),1)::integer capacidade from public.lavadores l
  where l.user_id=c.user_id) cap
cross join lateral (select count(distinct a.vaga_agenda) vagas_ocupadas from public.agendamentos a
  where a.user_id=c.user_id
    and a.status<>'cancelado'
    and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(c.inicio-case when p_transporte then interval '30 minutes' else interval '0 minutes' end,c.inicio+make_interval(mins=>c.minutos)+case when p_transporte then interval '30 minutes' else interval '0 minutes' end,'[)')) ocupacao
  where c.inicio-case when p_transporte then interval '30 minutes' else interval '0 minutes' end>now()
    and c.inicio<=now()+interval '90 days'
    and ocupacao.vagas_ocupadas<cap.capacidade
order by c.inicio
$function$
;

CREATE OR REPLACE FUNCTION public.solicitar_lavagem_com_comprovante(p_slug text, p_servico uuid, p_bairro uuid, p_plano uuid, p_cliente text, p_telefone text, p_endereco text, p_inicio timestamp with time zone, p_whatsapp boolean, p_confirmacao_whatsapp boolean, p_transporte boolean, p_endereco_devolucao text, p_placa text, p_modelo_veiculo text, p_conclusao_whatsapp boolean, p_documento text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_pedido uuid;
 v_comprovante jsonb;
 v_confirmacao_automatica boolean;
 v_documento text:=regexp_replace(upper(p_documento),'[^A-Z0-9]','','g');
 v_modelo text:=nullif(upper(trim(p_modelo_veiculo)),'');
 v_placa text:=upper(regexp_replace(trim(p_placa),'[-[:space:]]','','g'));
begin
 if v_documento is null or v_documento !~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$' then
  raise exception 'Informe o CPF ou CNPJ no formato correto.' using errcode='22023';
 end if;
 if v_placa is null or v_placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then
  raise exception 'Informe uma placa válida.' using errcode='22023';
 end if;
 if v_modelo is not null and char_length(v_modelo) not between 2 and 80 then
  raise exception 'Informe a marca e o modelo ou deixe o campo em branco.' using errcode='22023';
 end if;
 perform expediente.validar(n.user_id,p_inicio,make_interval(mins=>s.minutos),p_transporte)
 from public.negocios n join public.servicos s on s.user_id=n.user_id
 where n.slug=p_slug and s.id=p_servico and s.ativo and p_inicio is not null;

 v_pedido:=public.solicitar_lavagem(p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio);
 update public.agendamentos set aceita_comprovante_whatsapp=coalesce(p_whatsapp,false),aceita_confirmacao_whatsapp=coalesce(p_confirmacao_whatsapp,false),retirada_devolucao=coalesce(p_transporte,false),endereco_devolucao=nullif(trim(p_endereco_devolucao),''),placa_veiculo=v_placa,modelo_veiculo=v_modelo,aceita_conclusao_whatsapp=coalesce(p_conclusao_whatsapp,false),cliente_documento=v_documento where id=v_pedido;
 select n.confirmacao_automatica into v_confirmacao_automatica from public.negocios n join public.agendamentos a on a.user_id=n.user_id where a.id=v_pedido;
 if coalesce(v_confirmacao_automatica,false) then perform public.confirmar_agendamento_interno(v_pedido,'automatica'); end if;
 select jsonb_build_object('id',a.id,'estabelecimento',n.nome,'servico',coalesce(p.nome,s.nome),'inicio',a.inicio,'valor',a.valor,'mensal',a.plano_id is not null,'retirada_devolucao',a.retirada_devolucao,'placa_veiculo',a.placa_veiculo,'modelo_veiculo',a.modelo_veiculo,'cliente',a.cliente,'confirmado',a.status='confirmado') into v_comprovante
 from public.agendamentos a join public.negocios n on n.user_id=a.user_id join public.servicos s on s.user_id=a.user_id and s.id=a.servico_id left join public.planos p on p.user_id=a.user_id and p.id=a.plano_id where a.id=v_pedido;
 return v_comprovante;
end
$function$
;
