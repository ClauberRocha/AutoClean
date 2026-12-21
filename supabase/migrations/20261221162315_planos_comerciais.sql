-- Planos da plataforma. public.planos continua sendo o catálogo de lavagens.
create table public.planos_comerciais (
  codigo text primary key check (codigo in ('Essencial','Profissional','Premium')),
  preco numeric(10,2) not null check (preco >= 0 and preco <> 'NaN'),
  whatsapp integer check (whatsapp >= 0 and (codigo <> 'Essencial' or whatsapp=0)),
  ia integer check (ia >= 0 and (codigo='Premium' or ia=0)),
  revisao integer not null default 0,
  check (codigo <> 'Essencial' or whatsapp is not null),
  check (codigo='Premium' or ia is not null)
);
insert into public.planos_comerciais(codigo,preco,whatsapp,ia) values
  ('Essencial',59.90,0,0),('Profissional',99.90,null,0),('Premium',149.90,null,null);
alter table public.planos_comerciais enable row level security;
revoke all on public.planos_comerciais from public, anon, authenticated;
grant select on public.planos_comerciais to authenticated;
create policy consultar_ofertas on public.planos_comerciais for select to authenticated using (true);

alter table public.profiles add column plano_comercial text references public.planos_comerciais(codigo);
create table private.consumo_comercial (
  conta uuid references public.profiles(id) on delete cascade,
  mes date, recurso text check(recurso in ('whatsapp','ia')),
  total bigint not null default 0,
  primary key(conta,mes,recurso)
);
alter table private.consumo_comercial enable row level security;
revoke all on private.consumo_comercial from public,anon,authenticated;

create function public.consulti_oferta(p_codigo text,p_revisao integer,p_preco numeric,p_whatsapp integer,p_ia integer)
returns void language plpgsql security definer set search_path='' as $$
declare anterior public.planos_comerciais; atual public.planos_comerciais;
begin
  perform private.exigir_admin_consulti();
  select * into strict anterior from public.planos_comerciais where codigo=p_codigo for update;
  if anterior.revisao is distinct from p_revisao then
    raise exception 'Plano alterado. Atualize a página.' using errcode='40001';
  end if;
  update public.planos_comerciais set preco=p_preco,whatsapp=p_whatsapp,ia=p_ia,revisao=revisao+1
    where codigo=p_codigo returning * into atual;
  insert into private.historico_comercial(conta,operador,acao,motivo,antes,depois)
    values(auth.uid(),auth.uid(),'oferta','Oferta comercial · '||p_codigo,to_jsonb(anterior),to_jsonb(atual));
end $$;

create function public.consulti_clientes()
returns table(conta uuid, email text, nome text, telefone text, slug text, plano text,
  situacao text, validade date, mensalidade numeric, revisao bigint, atualizado timestamptz, plano_comercial text)
language sql stable security definer set search_path='' as $$
  select c.*,p.plano_comercial from public.consulti_contas() c join public.profiles p on p.id=c.conta
$$;

-- Reutiliza as validações de validade e concorrência e registra o plano na mesma transação.
create function public.consulti_contratar(p_conta uuid,p_revisao bigint,p_acao text,p_motivo text,
  p_validade date,p_valor numeric,p_codigo text)
returns void language plpgsql security definer set search_path='' as $$
declare perfil public.profiles; novo public.profiles;
begin
  perform private.exigir_admin_consulti();
  select * into strict perfil from public.profiles where id=p_conta for update;
  if perfil.revisao_comercial is distinct from p_revisao then
    raise exception 'Conta alterada. Atualize o painel.' using errcode='40001';
  end if;
  if not exists(select from public.planos_comerciais where codigo=p_codigo)
     or coalesce(length(trim(p_motivo)),0) not between 3 and 300
     or p_valor is null or p_valor not between 0 and 9999999999.99 or round(p_valor,2)<>p_valor then
    raise exception 'Confira plano, mensalidade e motivo.' using errcode='22023';
  end if;
  if p_acao in ('ativar','renovar') then
    perform public.consulti_alterar(p_conta,p_revisao,p_acao,p_motivo,p_validade,p_valor);
  elsif p_acao='trocar' and perfil.plano<>'trial' and not perfil.suspensa then
    update public.profiles set mensalidade=p_valor,revisao_comercial=revisao_comercial+1 where id=p_conta;
  else
    raise exception 'Ação inválida.' using errcode='22023';
  end if;
  update public.profiles set plano_comercial=p_codigo where id=p_conta returning * into novo;
  insert into private.historico_comercial(conta,operador,acao,motivo,antes,depois)
    values(p_conta,auth.uid(),'trocar',trim(p_motivo),
      jsonb_build_object('codigo',perfil.plano_comercial,'valor',perfil.mensalidade),
      jsonb_build_object('codigo',novo.plano_comercial,'valor',novo.mensalidade));
end $$;

-- Uma unidade por tentativa de chamada externa. O contador acompanha a conta nas trocas.
create function public.reservar_franquia(p_conta uuid,p_recurso text)
returns boolean language plpgsql security definer set search_path='' as $$
declare teto integer; periodo date:=date_trunc('month',now() at time zone 'America/Fortaleza')::date;
begin
  if p_recurso is null or p_recurso not in ('ia','whatsapp') then return false; end if;
  select case p_recurso when 'ia' then c.ia else c.whatsapp end into teto
    from public.profiles p join public.planos_comerciais c on c.codigo=coalesce(p.plano_comercial,'Premium')
    where p.id=p_conta and private.situacao_comercial(p) in ('teste','ativa') for share of p,c;
  if not found or teto=0 then return false; end if;
  insert into private.consumo_comercial as u values(p_conta,periodo,p_recurso,1)
    on conflict(conta,mes,recurso) do update set total=u.total+1 where teto is null or u.total<teto;
  return found;
end $$;

create function public.meu_consumo()
returns table(recurso text,total bigint) language sql stable security definer set search_path='' as $$
  select recurso,total from private.consumo_comercial
    where conta=auth.uid() and mes=date_trunc('month',now() at time zone 'America/Fortaleza')::date
$$;
revoke all on function public.reservar_franquia(uuid,text) from public,anon,authenticated;
grant execute on function public.reservar_franquia(uuid,text) to service_role;
revoke all on function public.consulti_oferta(text,integer,numeric,integer,integer),
  public.consulti_clientes(), public.consulti_contratar(uuid,bigint,text,text,date,numeric,text),
  public.meu_consumo() from public,anon;
grant execute on function public.consulti_oferta(text,integer,numeric,integer,integer),
  public.consulti_clientes(), public.consulti_contratar(uuid,bigint,text,text,date,numeric,text),
  public.meu_consumo() to authenticated;

create function private.exigir_profissional() returns trigger
language plpgsql security definer set search_path='' as $$
declare dono uuid;
begin
  if tg_table_name='agendamentos' then
    if tg_op='INSERT' then
      if new.lavador_id is null and new.plano_id is null and new.assinatura_id is null then return new; end if;
    elsif (new.lavador_id is null or new.lavador_id is not distinct from old.lavador_id)
      and (new.plano_id is null or new.plano_id is not distinct from old.plano_id)
      and (new.assinatura_id is null or new.assinatura_id is not distinct from old.assinatura_id)
      and new.user_id=old.user_id then return new;
    end if;
  end if;
  if tg_table_name='pendencias_assinatura' then
    select user_id into dono from public.assinaturas where id=
      case when tg_op='DELETE' then old.assinatura_id else new.assinatura_id end;
  elsif tg_op='DELETE' then dono:=old.user_id;
  else dono:=new.user_id; end if;
  if exists(select from public.profiles where id=dono and plano_comercial='Essencial') then
    raise exception 'Recurso disponível a partir do Profissional.' using errcode='42501',hint='PLANO_COMERCIAL';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function private.exigir_profissional() from public,anon,authenticated;
do $$
declare t text;
begin
  foreach t in array array['lavadores','planos','assinaturas','pendencias_assinatura'] loop
    execute format('create trigger exigir_profissional before insert or update or delete on public.%I
      for each row execute function private.exigir_profissional()',t);
  end loop;
end $$;
create trigger exigir_profissional before insert or update of lavador_id,plano_id,assinatura_id,user_id on public.agendamentos
  for each row execute function private.exigir_profissional();

CREATE OR REPLACE FUNCTION public.catalogo_publico(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('whatsapp',c.whatsapp is distinct from 0,'nome',n.nome,'logo_url',n.logo_url,'cor',n.cor,'telefone',n.telefone,
    'servicos',coalesce((select jsonb_agg(jsonb_build_object('id',id,'nome',nome,'descricao',descricao,'preco',preco,'minutos',minutos) order by nome) from public.servicos where user_id=n.user_id and ativo),'[]'),
    'bairros',coalesce((select jsonb_agg(jsonb_build_object('id',id,'nome',nome) order by nome) from public.bairros where user_id=n.user_id and ativo),'[]'),
    'planos',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nome',p.nome,'preco',p.preco,'lavagens',p.lavagens,'servico_id',p.servico_id) order by p.nome) from public.planos p join public.servicos s on s.user_id=p.user_id and s.id=p.servico_id where c.codigo<>'Essencial' and p.user_id=n.user_id and p.ativo and s.ativo),'[]'))
  from public.negocios n join public.profiles pf on pf.id=n.user_id
  join public.planos_comerciais c on c.codigo=coalesce(pf.plano_comercial,'Premium') where n.slug=p_slug
$function$;
