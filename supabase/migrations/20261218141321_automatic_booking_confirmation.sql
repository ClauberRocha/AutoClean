alter table public.negocios add column if not exists confirmacao_automatica boolean not null default false;

create or replace function public.confirmar_agendamento_interno(p_id uuid)
returns void language plpgsql security definer set search_path to ''
as $function$
declare
  pedido public.agendamentos;
  plano public.planos;
  assinatura uuid;
  i integer;
begin
  select * into strict pedido from public.agendamentos where id=p_id and status='pendente' and reserva_inicio>now() for update;
  if pedido.plano_id is not null then
    select * into strict plano from public.planos where id=pedido.plano_id and user_id=pedido.user_id and ativo;
    insert into public.assinaturas(user_id,plano_id,cliente,telefone,inicio_ciclo,lavagens,valor)
    values(pedido.user_id,plano.id,pedido.cliente,pedido.telefone,pedido.inicio,plano.lavagens,pedido.valor)
    returning id into assinatura;
    for i in 1..plano.lavagens-1 loop
      insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,cliente_documento,telefone,endereco,placa_veiculo,modelo_veiculo,retirada_devolucao,endereco_devolucao,aceita_conclusao_whatsapp,inicio,status,valor)
      values(pedido.user_id,pedido.servico_id,pedido.bairro_id,plano.id,assinatura,pedido.cliente,pedido.cliente_documento,pedido.telefone,pedido.endereco,pedido.placa_veiculo,pedido.modelo_veiculo,pedido.retirada_devolucao,pedido.endereco_devolucao,pedido.aceita_conclusao_whatsapp,pedido.inicio+make_interval(days=>i*least(7,28/plano.lavagens)),'confirmado',0);
    end loop;
  end if;
  update public.agendamentos set status='confirmado',assinatura_id=assinatura where id=p_id;
end
$function$;
revoke execute on function public.confirmar_agendamento_interno(uuid) from public,anon,authenticated;

create or replace function public.confirmar_agendamento(p_id uuid)
returns void language plpgsql security definer set search_path to ''
as $function$
declare v_user uuid;
begin
  select user_id into strict v_user from public.agendamentos where id=p_id;
  if v_user <> auth.uid() then raise exception 'Acesso negado.' using errcode='42501'; end if;
  perform public.confirmar_agendamento_interno(p_id);
end
$function$;

create or replace function public.bloquear_pedido_pendente_duplicado()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.status='pendente' and exists(select 1 from public.agendamentos a where a.user_id=new.user_id and a.id<>new.id and a.status='pendente' and ((nullif(trim(a.telefone),'') is not null and a.telefone=new.telefone) or (new.cliente_documento is not null and a.cliente_documento=new.cliente_documento))) then
    raise exclusion_violation using message='Este cliente já possui uma solicitação aguardando confirmação.',hint='PEDIDO_PENDENTE';
  end if;
  return new;
end
$function$;

create or replace function public.atribuir_vaga_agenda()
returns trigger language plpgsql set search_path to ''
as $function$
declare v_capacidade integer;
begin
  if new.status='cancelado' then new.vaga_agenda:=null; return new; end if;
  select greatest(count(*)::integer,1) into v_capacidade from public.lavadores where user_id=new.user_id and ativo=true;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,1));
  select vaga into new.vaga_agenda from generate_series(1,v_capacidade) as vagas(vaga)
   where not exists(select 1 from public.agendamentos a where a.user_id=new.user_id and a.id<>new.id and a.status<>'cancelado' and a.vaga_agenda=vaga and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(new.reserva_inicio,new.reserva_fim,'[)'))
   order by (vaga is distinct from new.vaga_agenda),vaga limit 1;
  if new.vaga_agenda is null then raise exclusion_violation using message='Horário indisponível, escolha outro.',hint='SEM_VAGA'; end if;
  return new;
end
$function$;

create or replace function public.solicitar_lavagem_com_comprovante(p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,p_endereco text,p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean,p_transporte boolean,p_endereco_devolucao text,p_placa text,p_modelo_veiculo text,p_conclusao_whatsapp boolean,p_documento text)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  comprovante jsonb;
  v_confirmacao_automatica boolean;
  documento text:=regexp_replace(upper(p_documento),'[^A-Z0-9]','','g');
  modelo text:=nullif(upper(trim(p_modelo_veiculo)),'');
  placa text;
  nome_cliente text;
begin
  if documento is null or documento !~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$' then raise exception 'Informe o CPF ou CNPJ no formato correto.' using errcode='22023'; end if;
  if modelo is not null and char_length(modelo) not between 2 and 80 then raise exception 'Informe a marca e o modelo ou deixe o campo em branco.' using errcode='22023'; end if;
  comprovante:=public.solicitar_lavagem(p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio);
  update public.agendamentos set aceita_comprovante_whatsapp=coalesce(p_whatsapp,false),aceita_confirmacao_whatsapp=coalesce(p_confirmacao_whatsapp,false),retirada_devolucao=coalesce(p_transporte,false),endereco_devolucao=nullif(trim(p_endereco_devolucao),'') where id=(comprovante->>'id')::uuid;
  update public.agendamentos set placa_veiculo=upper(regexp_replace(trim(p_placa),'[-[:space:]]','','g')),modelo_veiculo=modelo,aceita_conclusao_whatsapp=coalesce(p_conclusao_whatsapp,false),cliente_documento=documento where id=(comprovante->>'id')::uuid returning placa_veiculo,cliente into placa,nome_cliente;
  select n.confirmacao_automatica into v_confirmacao_automatica from public.negocios n where n.slug=p_slug;
  if coalesce(v_confirmacao_automatica,false) then perform public.confirmar_agendamento_interno((comprovante->>'id')::uuid); end if;
  return comprovante || jsonb_build_object('placa_veiculo',placa,'modelo_veiculo',modelo,'cliente',nome_cliente,'confirmado',coalesce(v_confirmacao_automatica,false));
end
$function$;
revoke execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text,text,boolean,text) from public,anon,authenticated;
grant execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text,text,boolean,text) to anon,authenticated;