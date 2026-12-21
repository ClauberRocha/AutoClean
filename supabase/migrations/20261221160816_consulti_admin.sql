-- Administração comercial da Consulti. Não atribui privilégios a nenhuma conta.
alter table public.profiles
  add column assinatura_ate date,
  add column mensalidade numeric(12,2) check (mensalidade >= 0),
  add column suspensa boolean not null default false,
  add column revisao_comercial bigint not null default 0;

-- Nem uma conta comum nem o painel alteram papéis pela API.
revoke insert, update, delete, truncate, references, trigger on public.user_roles, public.profiles
  from public, anon, authenticated;

create table private.historico_comercial (
  id bigint generated always as identity primary key,
  conta uuid not null,
  operador uuid not null,
  instante timestamptz not null default clock_timestamp(),
  acao text not null,
  motivo text not null,
  antes jsonb not null,
  depois jsonb not null
);
create index historico_comercial_conta on private.historico_comercial(conta,id desc);
alter table private.historico_comercial enable row level security;
revoke all on private.historico_comercial from public,anon,authenticated;

create function private.exigir_admin_consulti() returns void
language plpgsql stable security invoker set search_path='' as $$
begin
  if not exists(select from public.user_roles where user_id=auth.uid() and role='admin') then
    raise exception 'Acesso restrito à administração.' using errcode='42501';
  end if;
end $$;
revoke all on function private.exigir_admin_consulti() from public,anon,authenticated;

create function private.situacao_comercial(p public.profiles) returns text
language sql stable set search_path='' as $$
  select case
    when p.suspensa then 'suspensa'
    when p.plano='trial' then case when p.trial_ends_at>now() then 'teste' else 'vencida' end
    when p.assinatura_ate < (now() at time zone 'America/Fortaleza')::date then 'vencida'
    else 'ativa' end
$$;
revoke all on function private.situacao_comercial(public.profiles) from public,anon,authenticated;

create function public.consulti_contas()
returns table(conta uuid, email text, nome text, telefone text, slug text, plano text,
  situacao text, validade date, mensalidade numeric, revisao bigint, atualizado timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.exigir_admin_consulti();
  return query
    select p.id,u.email::text,n.nome,n.telefone,n.slug,p.plano,private.situacao_comercial(p),
      case when p.plano='trial' then ((p.trial_ends_at-interval '1 microsecond') at time zone 'America/Fortaleza')::date
           else p.assinatura_ate end,
      p.mensalidade,p.revisao_comercial,n.updated_at
    from public.profiles p
    join auth.users u on u.id=p.id and u.deleted_at is null
    left join public.negocios n on n.user_id=p.id
    order by n.nome nulls last,p.id;
end $$;

create function public.consulti_historico(p_conta uuid)
returns table(instante timestamptz, acao text, motivo text, operador uuid, antes jsonb, depois jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.exigir_admin_consulti();
  return query select h.instante,h.acao,h.motivo,h.operador,h.antes,h.depois
    from private.historico_comercial h where h.conta=p_conta order by h.id desc limit 20;
end $$;

create function public.consulti_alterar(
  p_conta uuid, p_revisao bigint, p_acao text, p_motivo text,
  p_validade date default null, p_valor numeric default null,
  p_nome text default null, p_telefone text default null, p_atualizado timestamptz default null
) returns void language plpgsql security definer set search_path='' as $$
declare
  perfil public.profiles;
  negocio public.negocios;
  inicio jsonb;
  fim jsonb;
  hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  perform private.exigir_admin_consulti();
  if coalesce(length(trim(p_motivo)),0) not between 3 and 300 then
    raise exception 'Informe um motivo de 3 a 300 caracteres.' using errcode='22023';
  end if;
  select * into strict perfil from public.profiles where id=p_conta for update;
  if perfil.revisao_comercial is distinct from p_revisao then
    raise exception 'A conta mudou. Atualize o painel e tente novamente.' using errcode='40001';
  end if;
  select * into negocio from public.negocios where user_id=p_conta for update;
  inicio:=jsonb_build_object('plano',perfil.plano,'teste',perfil.trial_ends_at,'ate',perfil.assinatura_ate,
    'valor',perfil.mensalidade,'suspensa',perfil.suspensa);
  if p_acao='cadastro' then
    if negocio.user_id is null or negocio.updated_at is distinct from p_atualizado then
      raise exception 'Cadastro indisponível ou desatualizado.' using errcode='40001';
    end if;
    if coalesce(length(trim(p_nome)),0) not between 2 and 100 or coalesce(p_telefone,'') !~ '^[0-9]{10,13}$' then
      raise exception 'Confira o nome e o telefone do estabelecimento.' using errcode='22023';
    end if;
    inicio:=jsonb_build_object('nome',negocio.nome,'telefone',negocio.telefone);
    update public.negocios set nome=trim(p_nome),telefone=p_telefone where user_id=p_conta;
    fim:=jsonb_build_object('nome',trim(p_nome),'telefone',p_telefone);
  elsif p_acao='suspender' and not perfil.suspensa then
    perfil.suspensa:=true;
  elsif p_acao='reativar' and perfil.suspensa then
    perfil.suspensa:=false;
  elsif p_acao='prorrogar' and perfil.plano='trial' and not perfil.suspensa then
    if p_validade is null or not isfinite(p_validade) or p_validade<hoje
      or ((p_validade+1)::timestamp at time zone 'America/Fortaleza')<=perfil.trial_ends_at then
      raise exception 'Escolha uma data posterior ao fim do teste.' using errcode='22023';
    end if;
    perfil.trial_ends_at:=(p_validade+1)::timestamp at time zone 'America/Fortaleza';
  elsif (p_acao='ativar' and perfil.plano='trial' or p_acao='renovar' and perfil.plano<>'trial')
        and not perfil.suspensa then
    if p_validade is null or not isfinite(p_validade) or p_validade<hoje or p_validade<=perfil.assinatura_ate
      or p_valor is null or p_valor not between 0 and 9999999999.99 or p_valor<>round(p_valor,2) then
      raise exception 'Confira a validade e o valor da mensalidade.' using errcode='22023';
    end if;
    perfil.plano:='mensal';
    perfil.assinatura_ate:=p_validade;
    perfil.mensalidade:=p_valor;
  else
    raise exception 'Ação incompatível com a situação da conta.' using errcode='22023';
  end if;
  update public.profiles set plano=perfil.plano,trial_ends_at=perfil.trial_ends_at,
    assinatura_ate=perfil.assinatura_ate,mensalidade=perfil.mensalidade,
    suspensa=perfil.suspensa,revisao_comercial=revisao_comercial+1 where id=p_conta;
  fim:=coalesce(fim,jsonb_build_object('plano',perfil.plano,'teste',perfil.trial_ends_at,
    'ate',perfil.assinatura_ate,'valor',perfil.mensalidade,'suspensa',perfil.suspensa));
  insert into private.historico_comercial(conta,operador,acao,motivo,antes,depois)
    values(p_conta,auth.uid(),p_acao,trim(p_motivo),inicio,fim);
end $$;

revoke all on function public.consulti_contas(), public.consulti_historico(uuid),
  public.consulti_alterar(uuid,bigint,text,text,date,numeric,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.consulti_contas(), public.consulti_historico(uuid),
  public.consulti_alterar(uuid,bigint,text,text,date,numeric,text,text,timestamptz) to authenticated;

-- Consultas do proprietário e o backup permanecem disponíveis.
-- Interrompe gravações pela API, inclusive RPCs com privilégios do definidor.
create function private.verificar_acesso_comercial() returns trigger
language plpgsql security definer set search_path='' as $$
declare dono uuid;
begin
  if current_setting('role',true) in ('anon','authenticated') then
    if tg_table_name='pendencias_assinatura' then
      select user_id into dono from public.assinaturas
        where id=case when tg_op='DELETE' then old.assinatura_id else new.assinatura_id end;
    elsif tg_op='DELETE' then dono:=old.user_id;
    else dono:=new.user_id;
    end if;
    if exists(select from public.profiles p where p.id=dono
        and private.situacao_comercial(p) in ('suspensa','vencida')) then
      -- Edição administrativa de cadastro continua possível para regularização.
      if not (tg_table_name='negocios' and tg_op='UPDATE' and exists(
        select from public.user_roles where user_id=auth.uid() and role='admin')) then
        raise exception 'Acesso do estabelecimento indisponível.' using errcode='42501',hint='ACESSO_INATIVO';
      end if;
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function private.verificar_acesso_comercial() from public,anon,authenticated;
do $guard$
declare tabela text;
begin
  foreach tabela in array array['negocios','agendamentos','assinaturas','pendencias_assinatura',
    'bairros','clientes','cobrancas','horarios_funcionamento','lavadores','planos','recebimentos','servicos'] loop
    execute format('create trigger acesso_comercial before insert or update or delete on public.%I
      for each row execute function private.verificar_acesso_comercial()',tabela);
  end loop;
end $guard$;
