alter table public.servicos
  drop constraint servicos_minutos_check,
  add constraint servicos_minutos_check check (minutos between 5 and 2640);

create or replace function public.agenda_horario() returns trigger
language plpgsql set search_path='' as $$
declare
  duracao int;
  inicio_local timestamp;
  fim_local timestamp;
begin
  if tg_op = 'INSERT' then
    select minutos into strict duracao from public.servicos where user_id=new.user_id and id=new.servico_id;
    new.fim := new.inicio + make_interval(mins=>duracao);
  elsif new.inicio is distinct from old.inicio or new.servico_id is distinct from old.servico_id then
    select minutos into strict duracao from public.servicos where user_id=new.user_id and id=new.servico_id;
    new.fim := new.inicio + make_interval(mins=>duracao);
  else
    new.fim := old.fim;
  end if;

  inicio_local := new.inicio at time zone 'America/Fortaleza';
  fim_local := new.fim at time zone 'America/Fortaleza';
  if inicio_local::time < time '08:00' or inicio_local::time >= time '18:00'
    or (new.fim - new.inicio <= interval '10 hours'
        and (fim_local::date <> inicio_local::date or fim_local::time > time '18:00'))
  then raise exception 'Atendimento fora do expediente.' using errcode='22023';
  end if;
  return new;
end $$;
