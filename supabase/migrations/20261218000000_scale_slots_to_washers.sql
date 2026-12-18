create or replace function public.atribuir_vaga_agenda()
returns trigger language plpgsql set search_path to '' as $function$
declare capacidade integer;
begin
  if new.status='cancelado' then new.vaga_agenda:=null; return new; end if;
  select greatest(count(*)::integer,1) into capacidade from public.lavadores where user_id=new.user_id and ativo;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,1));
  select vaga into new.vaga_agenda from generate_series(1,capacidade) as vagas(vaga)
  where not exists (select 1 from public.agendamentos a where a.user_id=new.user_id and a.id<>new.id and a.status<>'cancelado' and a.vaga_agenda=vaga and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(new.reserva_inicio,new.reserva_fim,'[)'))
  order by (vaga is distinct from new.vaga_agenda),vaga limit 1;
  if new.vaga_agenda is null then raise exclusion_violation using message='Todas as vagas estão ocupadas neste horário.'; end if;
  return new;
end $function$;

create or replace function public.bloquear_pedido_pendente_duplicado()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.status='pendente' and exists (select 1 from public.agendamentos a where a.user_id=new.user_id and a.id<>new.id and a.status='pendente' and ((nullif(trim(a.telefone),'') is not null and a.telefone=new.telefone) or (new.cliente_documento is not null and a.cliente_documento=new.cliente_documento))) then
    raise exclusion_violation using message='Este cliente já possui um pedido aguardando confirmação.';
  end if;
  return new;
end $function$;
