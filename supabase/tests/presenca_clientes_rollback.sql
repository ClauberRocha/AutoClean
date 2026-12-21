begin;
set local lock_timeout='3s';
\ir ../migrations/20261221190314_presenca_clientes.sql
create temp table casos(caso text,ok boolean);
grant insert on casos to anon,authenticated;
do $teste$
declare adm uuid:=gen_random_uuid(); loja uuid:=gen_random_uuid(); outra uuid:=gen_random_uuid();
begin
  insert into auth.users(id,email) select u,u::text||'@example.invalid' from unnest(array[adm,loja,outra]) u;
  insert into public.user_roles(user_id,role) values(adm,'admin');
  set local role anon;
  begin
    perform public.registrar_presenca();
    insert into casos values('anon envia',false);
  exception when insufficient_privilege then insert into casos values('anon bloqueado',true);end;
  begin
    perform public.consulti_online();
    insert into casos values('anon lista',false);
  exception when insufficient_privilege then insert into casos values('lista privada',true);end;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',loja::text,true);
  perform public.registrar_presenca();
  perform public.registrar_presenca();
  begin
    perform public.consulti_online();
    insert into casos values('loja lista',false);
  exception when insufficient_privilege then insert into casos values('loja isolada',true);end;
  begin
    update private.presenca_clientes set conta=outra where conta=loja;
    insert into casos values('alteração direta',false);
  exception when insufficient_privilege then insert into casos values('sem alteração direta',true);end;
  perform set_config('request.jwt.claim.sub',adm::text,true);
  insert into casos values('admin e sinais repetidos',public.consulti_online()=array[loja]);
  reset role;
  update private.presenca_clientes set ultimo_sinal=statement_timestamp()-interval '75 seconds' where conta=loja;
  set local role authenticated;
  insert into casos values('expiração',cardinality(public.consulti_online())=0);
  perform set_config('request.jwt.claim.sub',loja::text,true);
  perform public.registrar_presenca();
  perform set_config('request.jwt.claim.sub',adm::text,true);
  insert into casos values('reconexão',public.consulti_online()=array[loja]);
  reset role;
end $teste$;
select count(*) testes,count(*) filter(where ok) aprovados,array_agg(caso) filter(where ok is not true) falhas from casos;
rollback;
