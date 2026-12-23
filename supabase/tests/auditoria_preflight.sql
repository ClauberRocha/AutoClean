-- Read-only checks before the migration. All counts should be zero.
-- No personal information is returned. Do not automatically repair/delete records.
select 'lavador de outra conta' as verificacao,count(*) as conflitos
from public.agendamentos a join public.lavadores l on l.id=a.lavador_id
where a.user_id<>l.user_id
union all
select 'cliente de outra conta',count(*)
from public.agendamentos a join public.clientes c on c.id=a.cliente_id
where a.user_id<>c.user_id
union all
select 'lavador com reservas sobrepostas',count(*)
from public.agendamentos a join public.agendamentos b
  on a.user_id=b.user_id and a.lavador_id=b.lavador_id and a.id<b.id
where a.status not in ('cancelado','concluido') and b.status not in ('cancelado','concluido')
  and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(b.reserva_inicio,b.reserva_fim,'[)')
union all
select 'telefone com pedidos pendentes duplicados',count(*)
from (select user_id,telefone from public.agendamentos where status='pendente'
      group by user_id,telefone having count(*)>1) d
union all
select 'documento com pedidos pendentes duplicados',count(*)
from (select user_id,cliente_documento from public.agendamentos
      where status='pendente' and cliente_documento is not null
      group by user_id,cliente_documento having count(*)>1) d
union all
select 'agendamento cancelado com recebimentos',count(*)
from public.agendamentos a join public.cobrancas c on c.agendamento_id=a.id and c.user_id=a.user_id
where a.status='cancelado' and c.valor_pago>0;
