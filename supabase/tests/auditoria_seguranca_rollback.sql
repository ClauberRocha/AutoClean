-- Execute on a disposable local database AFTER applying all migrations.
-- Every failed assertion raises an error; no fixture is persisted.
\set ON_ERROR_STOP on
begin;
set local lock_timeout='5s';
do $test$
declare
  loja uuid:=gen_random_uuid(); outra uuid:=gen_random_uuid();
  serv uuid; area uuid; serv2 uuid; area2 uuid;
  lav uuid; lav2 uuid; lav_externo uuid; cliente_externo uuid;
  primeiro uuid; segundo uuid; terceiro uuid; externo uuid;
  cobranca_id uuid; versao timestamptz; recibo uuid; inicio_teste timestamptz;
begin
  inicio_teste:=((current_date+2)+time '10:00') at time zone 'America/Fortaleza';
  insert into auth.users(id,email)
    select u,u::text||'@example.invalid' from unnest(array[loja,outra]) u;
  insert into public.negocios(user_id,nome,slug,telefone)
    select u,'Teste auditoria','auditoria-'||u::text,'85999123456' from unnest(array[loja,outra]) u;
  insert into public.servicos(user_id,nome,preco,minutos) values(loja,'Lavagem',80,60) returning id into serv;
  insert into public.servicos(user_id,nome,preco,minutos) values(outra,'Lavagem',80,60) returning id into serv2;
  insert into public.bairros(user_id,nome) values(loja,'Centro') returning id into area;
  insert into public.bairros(user_id,nome) values(outra,'Centro') returning id into area2;
  insert into public.lavadores(user_id,nome,telefone) values(loja,'Lavador 1','85999123451') returning id into lav;
  insert into public.lavadores(user_id,nome,telefone) values(loja,'Lavador 2','85999123452') returning id into lav2;
  insert into public.lavadores(user_id,nome,telefone) values(outra,'Lavador externo','85999123453') returning id into lav_externo;
  insert into public.agendamentos(user_id,servico_id,bairro_id,cliente,telefone,endereco,inicio,status,valor)
    values(outra,serv2,area2,'Cliente externo','85999123454','Rua Teste 10',inicio_teste,'confirmado',80)
    returning id,cliente_id into externo,cliente_externo;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',loja::text,true);
  -- Same direct INSERT columns as ManualBooking; the triggers calculate the interval.
  insert into public.agendamentos(user_id,servico_id,bairro_id,cliente,telefone,endereco,inicio,status,valor)
    values(loja,serv,area,'Cliente um','85999123455','Rua Teste 10',inicio_teste,'confirmado',80)
    returning id into primeiro;
  insert into public.agendamentos(user_id,servico_id,bairro_id,cliente,telefone,endereco,inicio,status,valor)
    values(loja,serv,area,'Cliente dois','85999123456','Rua Teste 20',inicio_teste,'confirmado',80)
    returning id into segundo;
  insert into public.agendamentos(user_id,servico_id,bairro_id,cliente,telefone,endereco,inicio,status,valor)
    values(loja,serv,area,'Cliente três','85999123457','Rua Teste 30',inicio_teste+interval '1 hour','confirmado',80)
    returning id into terceiro;
  if exists(select from public.agendamentos where id=externo) then
    raise exception 'Falha: RLS expôs agendamento externo.';
  end if;
  update public.agendamentos set lavador_id=lav where id=primeiro;
  update public.agendamentos set lavador_id=lav where id=terceiro; -- adjacent interval is allowed
  begin
    update public.agendamentos set lavador_id=lav where id=segundo;
    raise exception 'Falha: sobreposição de lavador aceita.';
  exception when exclusion_violation then null;
  end;
  begin
    update public.agendamentos set lavador_id=lav_externo where id=segundo;
    raise exception 'Falha: lavador de outra conta aceito.';
  exception when foreign_key_violation then null;
  end;
  update public.agendamentos set lavador_id=lav2 where id=segundo;
  begin
    update public.agendamentos set status='cancelado' where id=primeiro;
    raise exception 'Falha: cancelamento direto permitido.';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.agendamentos where id=primeiro;
    raise exception 'Falha: exclusão direta permitida.';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.agendamentos set cliente_id=cliente_externo where id=primeiro;
    raise exception 'Falha: alteração direta de cliente permitida.';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.agendamentos(user_id,servico_id,bairro_id,cliente,telefone,endereco,inicio,status,valor)
      values(loja,serv,area,'Cliente quatro','85999123458','Rua Teste 40',inicio_teste+interval '3 hours','concluido',80);
    raise exception 'Falha: conclusão por INSERT permitida.';
  exception when insufficient_privilege then null;
  end;

  -- Real receiving and cancellation RPCs, not simulated payment values.
  select id,updated_at into strict cobranca_id,versao from public.cobrancas where agendamento_id=primeiro;
  recibo:=public.atualizar_recebimento(cobranca_id,versao,0,0,20,'pix',gen_random_uuid(),null);
  if recibo is null then raise exception 'Falha: recebimento válido não registrado.'; end if;
  begin
    perform public.cancelar_agendamento(primeiro);
    raise exception 'Falha: agendamento com recebimento cancelado.';
  exception when check_violation then null;
  end;
  begin
    perform public.cancelar_agendamento(externo);
    raise exception 'Falha: cancelamento de outra conta permitido.';
  exception when insufficient_privilege then null;
  end;
  perform public.cancelar_agendamento(segundo);
  if (select status from public.agendamentos where id=segundo) is distinct from 'cancelado' then
    raise exception 'Falha: cancelamento válido não aplicado.';
  end if;
  perform public.concluir_lavagem(primeiro,now()-interval '1 hour');
  if (select status from public.agendamentos where id=primeiro) is distinct from 'concluido' then
    raise exception 'Falha: conclusão válida não aplicada.';
  end if;
  if not exists(select from public.recebimentos where id=recibo) then
    raise exception 'Falha: recebimento não foi preservado.';
  end if;
  reset role;

  -- Also protect privileged writers; FK must hold regardless of RLS.
  begin
    update public.agendamentos set cliente_id=cliente_externo where id=primeiro;
    raise exception 'Falha: cliente de outra conta aceito.';
  exception when foreign_key_violation then null;
  end;
  delete from public.lavadores where id=lav;
  if not exists(select from public.agendamentos where id=terceiro and user_id=loja and lavador_id is null) then
    raise exception 'Falha: remoção de lavador alterou o proprietário ou o agendamento.';
  end if;
  delete from public.clientes where id=(select cliente_id from public.agendamentos where id=terceiro);
  if not exists(select from public.agendamentos where id=terceiro and user_id=loja and cliente_id is null) then
    raise exception 'Falha: remoção de cliente alterou o proprietário ou o agendamento.';
  end if;

  set local role anon;
  begin
    perform public.concluir_lavagem(externo,now());
    raise exception 'Falha: RPC de conclusão acessível sem autenticação.';
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise notice 'Testes de segurança e integridade: OK';
end $test$;
rollback;
