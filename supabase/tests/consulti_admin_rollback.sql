-- Para executar com psql a partir deste arquivo, use a conexão de teste apropriada.
BEGIN;
SET LOCAL lock_timeout='3s';
\ir ../migrations/20261221160816_consulti_admin.sql
create temporary table testes(caso text,ok boolean);
grant insert on testes to authenticated,anon;
do $teste$
declare
  adm uuid:=gen_random_uuid(); cliente uuid:=gen_random_uuid(); outro uuid:=gen_random_uuid();
  hoje date:=(now() at time zone 'America/Fortaleza')::date;
  v timestamptz; info text; serv uuid; bairro uuid;
begin
  insert into auth.users(id,email) select x,x::text||'@example.invalid' from unnest(array[adm,cliente,outro]) x;
  insert into public.user_roles(user_id,role) values(adm,'admin');
  insert into public.negocios(user_id,nome,slug,telefone)
    select x,'Teste comercial','teste-'||left(x::text,8),'85999999999' from unnest(array[cliente,outro]) x;
  insert into public.servicos(user_id,nome,preco,minutos) values(cliente,'Teste',60,60) returning id into serv;
  insert into public.bairros(user_id,nome) values(cliente,'Centro') returning id into bairro;
  select updated_at into v from public.negocios where user_id=cliente;
  set local role anon;
  begin
    perform public.consulti_contas(); insert into testes values('anon',false);
  exception when insufficient_privilege then insert into testes values('anon bloqueado',true); end;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',cliente::text,true);
  begin perform public.consulti_contas();insert into testes values('lista',false);
  exception when insufficient_privilege then insert into testes values('lista restrita',true);end;
  begin perform public.consulti_historico(outro);insert into testes values('historico',false);
  exception when insufficient_privilege then insert into testes values('histórico restrito',true);end;
  begin perform public.consulti_alterar(cliente,0,'ativar','teste',hoje+30,1);insert into testes values('autoativação',false);
  exception when insufficient_privilege then insert into testes values('autoativação bloqueada',true);end;
  begin insert into public.user_roles(user_id,role) values(cliente,'admin');insert into testes values('papel',false);
  exception when insufficient_privilege then insert into testes values('autopromoção bloqueada',true);end;
  perform set_config('request.jwt.claim.sub',adm::text,true);
  insert into testes select 'admin lista teste',count(*)=1 from public.consulti_contas() where conta=cliente and situacao='teste';
  perform public.consulti_alterar(cliente,0,'cadastro','Dados corrigidos',null,null,'Teste novo','85999999990',v);
  insert into testes select 'cadastro',nome='Teste novo' and telefone='85999999990' from public.consulti_contas() where conta=cliente;
  perform public.consulti_alterar(cliente,1,'prorrogar','Mais dias',hoje+22);
  insert into testes select 'prorrogar teste',validade=hoje+22 from public.consulti_contas() where conta=cliente;
  begin perform public.consulti_alterar(cliente,2,'ativar','Inválido',hoje-1,-1); insert into testes values('validação',false);
  exception when invalid_parameter_value then insert into testes values('validade inválida',true);end;
  perform public.consulti_alterar(cliente,2,'ativar','Contrato',hoje+30,99.90);
  insert into testes select 'ativação',situacao='ativa' and mensalidade=99.90 from public.consulti_contas() where conta=cliente;
  begin perform public.consulti_alterar(cliente,2,'suspender','Desatualizado');insert into testes values('revisão',false);
  exception when serialization_failure then insert into testes values('edição concorrente bloqueada',true);end;
  perform public.consulti_alterar(cliente,3,'renovar','Renovação',hoje+60,120);
  insert into testes select 'renovação',validade=hoje+60 and mensalidade=120 from public.consulti_contas() where conta=cliente;
  perform public.consulti_alterar(cliente,4,'suspender','Solicitação');
  perform set_config('request.jwt.claim.sub',cliente::text,true);
  insert into testes select 'leitura isolada após suspensão',count(*)=1 and bool_and(user_id=cliente) from public.negocios;
  begin insert into public.bairros(user_id,nome) values(cliente,'Teste');insert into testes values('suspensão',false);
  exception when insufficient_privilege then get stacked diagnostics info=pg_exception_hint;insert into testes values('suspensão',info='ACESSO_INATIVO');end;
  reset role;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  begin
    perform public.solicitar_lavagem_com_comprovante('teste-'||left(cliente::text,8),serv,bairro,null,'Teste','85999999999',
      'Rua Teste 100',((hoje+2)+time '09:00') at time zone 'America/Fortaleza',false,false,false,null,'ABC1D23','TESTE',false,'52998224725');
    insert into testes values('pedido público',false);
  exception when insufficient_privilege then get stacked diagnostics info=pg_exception_hint;
    insert into testes values('pedido público bloqueado',info='ACESSO_INATIVO');end;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',outro::text,true);
  insert into public.bairros(user_id,nome) values(outro,'Outro');
  insert into testes select 'outro estabelecimento ativo',count(*)=1 from public.bairros where user_id=outro;
  perform set_config('request.jwt.claim.sub',adm::text,true);
  perform public.consulti_alterar(cliente,5,'reativar','Regularização');
  insert into testes select 'histórico com responsável',count(*)=6 and bool_and(operador=adm and antes<>depois) from public.consulti_historico(cliente);
  perform set_config('request.jwt.claim.sub',cliente::text,true);
  insert into public.bairros(user_id,nome) values(cliente,'Retorno');
  insert into testes select 'reativação',count(*)=1 from public.bairros where user_id=cliente and nome='Retorno';
  reset role;
  update public.profiles set assinatura_ate=hoje-1 where id=cliente;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',adm::text,true);
  perform public.consulti_alterar(cliente,6,'suspender','Congelar acesso');
  perform public.consulti_alterar(cliente,7,'reativar','Sem alterar a validade');
  insert into testes select 'vencimento',situacao='vencida' from public.consulti_contas() where conta=cliente;
  perform set_config('request.jwt.claim.sub',cliente::text,true);
  begin update public.negocios set nome='Mudança' where user_id=cliente;
    insert into testes values('gravação após vencimento',false);
  exception when insufficient_privilege then get stacked diagnostics info=pg_exception_hint;
    insert into testes values('gravação após vencimento bloqueada',info='ACESSO_INATIVO');end;
  reset role;
end $teste$;
select * from testes order by caso;
rollback;