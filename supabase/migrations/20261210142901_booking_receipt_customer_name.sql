create or replace function public.solicitar_lavagem_com_comprovante(
  p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,
  p_endereco text,p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean,
  p_transporte boolean,p_endereco_devolucao text,p_placa text,p_modelo_veiculo text,p_conclusao_whatsapp boolean,p_documento text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  comprovante jsonb;
  documento text:=regexp_replace(upper(p_documento),'[^A-Z0-9]','','g');
  modelo text:=nullif(upper(trim(p_modelo_veiculo)),'');
  placa text;
  nome_cliente text;
begin
  if documento is null or documento !~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$' then
    raise exception 'Informe o CPF ou CNPJ no formato correto.' using errcode='22023';
  end if;
  if modelo is not null and char_length(modelo) not between 2 and 80 then
    raise exception 'Informe a marca e o modelo ou deixe o campo em branco.' using errcode='22023';
  end if;
  comprovante:=public.solicitar_lavagem_com_comprovante(
    p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio,
    p_whatsapp,p_confirmacao_whatsapp,p_transporte,p_endereco_devolucao,p_placa
  );
  update public.agendamentos set
    cliente_documento=documento,modelo_veiculo=modelo,aceita_conclusao_whatsapp=coalesce(p_conclusao_whatsapp,false)
  where id=(comprovante->>'id')::uuid returning placa_veiculo,cliente into placa,nome_cliente;
  return comprovante || jsonb_build_object('placa_veiculo',placa,'modelo_veiculo',modelo,'cliente',nome_cliente);
end $$;

create or replace function public.reservar_envio_comprovante(p_id uuid,p_slug text) returns jsonb
language plpgsql set search_path='' as $$
declare
  pedido public.agendamentos;
  comprovante jsonb;
begin
  select a.* into pedido from public.agendamentos a
  join public.negocios n on n.user_id=a.user_id
  where a.id=p_id and n.slug=p_slug and a.aceita_comprovante_whatsapp
    and a.status='pendente' and a.created_at > now()-interval '15 minutes'
    and a.comprovante_whatsapp_tentado_em is null;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(pedido.user_id::text || ':' || pedido.telefone,0));
  if exists(select 1 from public.agenda…7689 tokens truncated…rch_path='' as $$
declare
  pedido public.agendamentos;
  comprovante jsonb;
begin
  select a.* into pedido from public.agendamentos a
  join public.negocios n on n.user_id=a.user_id
  where a.id=p_id and n.slug=p_slug and a.aceita_comprovante_whatsapp
    and a.status='pendente' and a.created_at > now()-interval '15 minutes'
    and a.comprovante_whatsapp_tentado_em is null;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(pedido.user_id::text || ':' || pedido.telefone,0));
  if exists(select 1 from public.agendamentos where user_id=pedido.user_id and telefone=pedido.telefone
    and comprovante_whatsapp_tentado_em > now()-interval '1 minute') then return null; end if;
  update public.agendamentos set comprovante_whatsapp_tentado_em=now()
  where id=pedido.id and comprovante_whatsapp_tentado_em is null and status='pendente' and aceita_comprovante_whatsapp;
  if not found then return null; end if;
  select jsonb_build_object('id',pedido.id,'estabelecimento',n.nome,'servico',coalesce(p.nome,s.nome),
    'inicio',pedido.inicio,'valor',pedido.valor,'mensal',pedido.plano_id is not null,'telefone',pedido.telefone,
    'retirada_devolucao',pedido.retirada_devolucao,
    'placa_veiculo',pedido.placa_veiculo,'modelo_veiculo',pedido.modelo_veiculo)
    into strict comprovante
  from public.negocios n
  join public.servicos s on s.user_id=n.user_id and s.id=pedido.servico_id
  left join public.planos p on p.user_id=n.user_id and p.id=pedido.plano_id
  where n.user_id=pedido.user_id;
  return comprovante;
end $$;
