-- Um único sinal por conta, sem histórico de navegação.
create table private.presenca_clientes (
  conta uuid primary key references auth.users(id) on delete cascade,
  ultimo_sinal timestamptz not null
);
alter table private.presenca_clientes enable row level security;
revoke all on private.presenca_clientes from public, anon, authenticated;

create function public.registrar_presenca() returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then
    raise exception 'Sessão necessária.' using errcode='42501';
  end if;
  insert into private.presenca_clientes as p (conta,ultimo_sinal)
    values(auth.uid(),statement_timestamp())
    on conflict (conta) do update set ultimo_sinal=excluded.ultimo_sinal
    where p.ultimo_sinal <= excluded.ultimo_sinal - interval '10 seconds';
end $$;

create function public.consulti_online() returns uuid[]
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.exigir_admin_consulti();
  return array(select conta from private.presenca_clientes
    where ultimo_sinal > statement_timestamp() - interval '75 seconds');
end $$;

revoke all on function public.registrar_presenca(), public.consulti_online() from public,anon,authenticated;
grant execute on function public.registrar_presenca(), public.consulti_online() to authenticated;
