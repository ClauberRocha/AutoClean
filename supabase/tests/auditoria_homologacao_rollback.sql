-- Homologação automatizada: executar somente no Supabase local descartável.
-- Exercita funções públicas e fluxos do usuário autenticado, com rollback integral.
\set ON_ERROR_STOP on
begin;
set local lock_timeout='5s';
do $homologacao$
declare
  loja uuid:=gen_random_uuid();
  serv uuid; area uuid; lav uuid; plano uuid;
  slug_teste text:='homolog-'||loja::text;
  inicio_teste timestamptz:=((current_date+3)+time '10:00') at time zone 'America/Fortaleza';
  manual uuid; pedido uuid; contrato uuid; cobranca_id uuid; versao timestamptz; recibo uuid;
  comprovante jsonb;
begin
  insert into auth.users(id,email) values(loja,loja::text||'@example.invalid');
  insert into public.negocios(user_id,nome,slug,telefone,confirmacao_automatica)
    values(loja,'Loja fictícia homologação',slug_teste,'85999123450',false);
  insert into public.servicos(user_id,nome,preco,minutos)
    values(loja,'Lavagem',80,60) returning id into serv;
  insert into public.bairros(user_id,nome) values(loja,'Centro') returning id into area;
  insert into public.lavadores(user_id,nome,telefone)
    values(loja,'Lavador teste','85999123451') returning id into lav;
  insert into public.planos(user_id,servico_id,nome,preco,lavagens,ativo)
    values(loja,serv,'Plano quatro lavagens',180,4,true) returning id into plano;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',loja::text,true);
  -- Atendimento manual, atribuição de lavador e cobrança pelo fluxo autorizado.
  insert into public.agendamentos(user_id,servico_id,bairro_id,cliente,telefone,endereco,inicio,status,valor)
    values(loja,serv,area,'Cliente manual','85999123452','Rua Fictícia 10',
      inicio_teste-interval '1 day','confirmado',80)
    returning id into manual;
  update public.agendamentos set lavador_id=lav where id=manual;
  select id,updated_at into strict cobranca_id,versao from public.cobrancas where agendamento_id=manual;
  recibo:=public.atualizar_recebimento(cobranca_id,versao,0,0,30,'pix',gen_random_uuid(),null);
  if recibo is null or not exists(
    select from public.cobrancas where id=cobranca_id and valor_pago=30
  ) then raise exception 'Falha: recebimento no atendimento manual.'; end if;
  if not exists(select from public.agendamentos where id=manual and lavador_id=lav and status='confirmado')
    then raise exception 'Falha: atendimento manual ou atribuição do lavador.'; end if;
  raise notice 'OK: atendimento manual, atribuição e pagamento parcial';

  -- Cliente anônimo cria solicitação mensal via mesma RPC da página pública.
  reset role;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  comprovante:=public.solicitar_lavagem_com_comprovante(
    slug_teste,serv,area,plano,'Cliente fictício mensal','85999123453','Rua Fictícia 20',
    inicio_teste,false,false,true,'Rua Fictícia 21','ABC1D23','Modelo teste',false,'52998224725');
  if comprovante is null or (comprovante->>'mensal')::boolean is distinct from true
    or (comprovante->>'confirmado')::boolean is distinct from false
    or (comprovante->>'valor')::numeric is distinct from 180
    then raise exception 'Falha: comprovante público do plano.'; end if;
  pedido:=(comprovante->>'id')::uuid;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',loja::text,true);
  if not exists(select from public.agendamentos where id=pedido and status='pendente'
      and reserva_inicio=inicio_teste-interval '30 minutes'
      and reserva_fim=inicio_teste+interval '90 minutes')
    then raise exception 'Falha: reserva de retirada e devolução.'; end if;
  raise notice 'OK: solicitação pública, comprovante e reserva de transporte';

  perform public.confirmar_agendamento(pedido);
  select assinatura_id into strict contrato from public.agendamentos where id=pedido and status='confirmado';
  if contrato is null
    or (select count(*) from public.agendamentos where assinatura_id=contrato and status='confirmado')<>4
    or (select sum(valor) from public.agendamentos where assinatura_id=contrato) is distinct from 180
    or (select count(*) from public.cobrancas c join public.agendamentos a on a.id=c.agendamento_id where a.assinatura_id=contrato)<>1
    then raise exception 'Falha: contratação mensal, lavagens ou cobrança do primeiro ciclo.'; end if;
  if exists(select from public.pendencias_assinatura where assinatura_id=contrato)
    then raise exception 'Falha: ciclo inicial deveria ter disponibilidade.'; end if;
  raise notice 'OK: confirmação do plano, quatro lavagens e cobrança única';

  perform public.renovar_assinatura(contrato);
  if (select count(*) from public.agendamentos where assinatura_id=contrato and status='confirmado')<>8
    or (select sum(valor) from public.agendamentos where assinatura_id=contrato) is distinct from 360
    or (select count(*) from public.cobrancas c join public.agendamentos a on a.id=c.agendamento_id where a.assinatura_id=contrato)<>2
    then raise exception 'Falha: renovação do plano ou duplicidade de mensalidade.'; end if;
  raise notice 'OK: renovação, oito lavagens e uma cobrança por ciclo';
  reset role;
end $homologacao$;
rollback;
