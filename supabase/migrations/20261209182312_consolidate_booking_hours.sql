-- The agenda_horario trigger validates the start time and stores the entire reservation window.
drop trigger if exists validar_horario on public.agendamentos;
