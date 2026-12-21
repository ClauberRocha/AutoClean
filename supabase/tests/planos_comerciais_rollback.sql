begin;
set local lock_timeout='3s';
\ir ../migrations/20261221162315_planos_comerciais.sql
create temporary table casos(caso text,ok boolean);
grant insert on casos to authenticated,anon,service_role;
do $run$
declare
  adm uuid:=gen_random_uuid(); loja uuid:=gen_random_uuid(); serv uuid;
  slug_t text:='teste-'||left(loja::text,8);
  prazo date:=current_date+30;
begin
  insert into auth.users(id,email) select x,x::text||'@example.invalid' from unnest(array[adm,loja]) x;
  insert into public.user_roles(user_id,role) values(adm,'admin');
  insert into public.negocios(user_id,nome,slug,telefone) values(loja,'Teste comercial',slug_t,'85999999999');
  insert into public.servicos(user_id,nome,preco,minutos) values(loja,'Teste',60,60) returning id into serv;
  insert into public.planos(user_id,servico_id,nome,preco,lavagens) values(loja,serv,'Lavagem',100,2);
  insert into casos select 'teste de 15 dias',trial_ends_at=now()+interval '15 days' from public.profiles where id=loja;
  set local role service_role;
  insert into casos values('teste premium',public.reservar_franquia(loja,'ia'));
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',loja::text,true);
  begin
    perform public.consulti_oferta('Premium',0,1,1,1);
    insert into casos values('oferta restrita',false);
  exception when insufficient_privilege then insert into casos values('oferta restrita',true);end;
  begin
    perform public.reservar_franquia(loja,'ia');
    insert into casos values('contador restrito',false);
  exception when insufficient_privilege then insert into casos values('contador restrito',true);end;
  begin
    perform public.consulti_contratar(loja,0,'ativar','teste',prazo,1,'Premium');
    insert into casos values('contrato restrito',false);
  exception when insufficient_privilege then insert into casos values('contrato restrito',true);end;
  perform set_config('request.jwt.claim.sub',adm::text,true);
  perform public.consulti_contratar(loja,0,'ativar','teste',prazo,59.90,'Essencial');
  insert into casos select 'ativação',plano_comercial='Essencial' and mensalidade=59.90 from public.consulti_clientes() where conta=loja;
  set local role anon;
  insert into casos select 'catálogo essencial',j->'planos'='[]' and j->>'whatsapp'='false' and jsonb_array_length(j->'servicos')>0 from public.catalogo_publico(slug_t) j;
  set local role service_role;
  insert into casos values('essencial sem integrações',not public.reservar_franquia(loja,'ia') and not public.reservar_franquia(loja,'whatsapp'));
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',loja::text,true);
  begin
    update public.planos set preco=10 where user_id=loja;
    insert into casos values('lavagem restrita',false);
  exception when insufficient_privilege then insert into casos values('lavagem restrita',true);end;
  begin
    insert into public.lavadores(user_id,nome,telefone) values(loja,'Teste','85999999999');
    insert into casos values('lavadores restritos',false);
  exception when insufficient_privilege then insert into casos values('lavadores restritos',true);end;
  perform set_config('request.jwt.claim.sub',adm::text,true);
  perform public.consulti_contratar(loja,1,'trocar','teste',null,99.90,'Profissional');
  perform public.consulti_oferta('Profissional',0,109.90,1,0);
  insert into casos select 'contrato preservado',mensalidade=99.90 and validade=prazo from public.consulti_clientes() where conta=loja;
  insert into casos select 'lavagens preservadas',jsonb_array_length(j->'planos')=1 and j->>'whatsapp'='true' from public.catalogo_publico(slug_t) j;
  set local role service_role;
  insert into casos values('WhatsApp permitido',public.reservar_franquia(loja,'whatsapp'));
  insert into casos values('franquia esgotada',not public.reservar_franquia(loja,'whatsapp'));
  insert into casos values('Profissional sem IA',not public.reservar_franquia(loja,'ia'));
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',loja::text,true);
  insert into casos select 'consumo próprio',count(*)=1 from public.meu_consumo() where recurso='whatsapp' and total=1;
  perform set_config('request.jwt.claim.sub',adm::text,true);
  insert into casos select 'isolamento',count(*)=0 from public.meu_consumo();
  perform public.consulti_contratar(loja,2,'renovar','teste',prazo+30,149.90,'Premium');
  set local role service_role;
  insert into casos values('Premium sem teto',public.reservar_franquia(loja,'ia') and public.reservar_franquia(loja,'whatsapp'));
  set local role authenticated;
  perform public.consulti_oferta('Premium',0,149.90,0,2);
  set local role service_role;
  insert into casos values('consumo mantido na troca',not public.reservar_franquia(loja,'ia'));
  insert into casos values('zero bloqueia',not public.reservar_franquia(loja,'whatsapp'));
  reset role;
  update public.profiles set plano='mensal' where id=adm;
  insert into casos values('pagante anterior',public.reservar_franquia(adm,'ia'));
  update public.profiles set suspensa=true where id=adm;
  insert into casos values('suspensão bloqueia IA',not public.reservar_franquia(adm,'ia'));
  update public.profiles set suspensa=false,assinatura_ate=current_date-1 where id=adm;
  insert into casos values('vencimento bloqueia IA',not public.reservar_franquia(adm,'ia'));
  update private.consumo_comercial set mes=mes-interval '1 month' where conta=loja and recurso='ia';
  insert into casos values('nova franquia mensal',public.reservar_franquia(loja,'ia'));
  set local role authenticated;
  begin
    perform public.consulti_oferta('Premium',0,1,null,null);
    insert into casos values('edição concorrente',false);
  exception when serialization_failure then insert into casos values('edição concorrente',true);end;
  begin
    perform public.consulti_contratar(loja,3,'trocar','teste',null,1,'Inexistente');
    insert into casos values('plano inválido',false);
  exception when invalid_parameter_value then insert into casos values('plano inválido',true);end;
  reset role;
end $run$;
select count(*) as testes,count(*) filter(where ok) as aprovados,array_agg(caso) filter(where ok is not true) as falhas from casos;
rollback;
