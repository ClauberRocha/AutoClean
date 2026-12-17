import { confirmationLink, dateLabel, money, whatsapp, formatBrazilianPhone, type Booking } from '../data'
import { formatCustomerDocument } from '../customerDocument'
import { ServiceTimes } from './ServiceCompletion'
import { BookingPaymentAction } from './BookingPaymentAction'

type Actions={busy:boolean;recordEntry:()=>void;complete:()=>void;openPayment:()=>void}

export function BookingDetails({booking:row,businessName,actions}:{booking:Booking;businessName?:string;actions?:Actions}) {
  return <div className="space-y-3">
    <p className="break-words text-sm text-muted-foreground">{dateLabel(row.inicio)} · {row.cliente}{!row.retirada_devolucao && ` · ${row.endereco}`}</p>
    <dl className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {row.placa_veiculo && <div><dt className="text-muted-foreground">Placa do veículo</dt><dd className="font-mono font-semibold">{row.placa_veiculo}</dd></div>}
      {row.modelo_veiculo && <div><dt className="text-muted-foreground">Marca e modelo</dt><dd className="break-words font-semibold">{row.modelo_veiculo}</dd></div>}
      {actions && row.cliente_documento && <div><dt className="text-muted-foreground">CPF/CNPJ</dt><dd className="font-semibold">{formatCustomerDocument(row.cliente_documento)}</dd></div>}
      {actions && <div><dt className="text-muted-foreground">WhatsApp</dt><dd className="font-semibold">{formatBrazilianPhone(row.telefone)}</dd></div>}
    </dl>
    {actions && <ServiceTimes booking={row}/>}
    {row.retirada_devolucao && <ol aria-label="Etapas do pedido" className="grid gap-2 rounded-xl bg-muted p-3 text-sm">
      <li><strong>Retirar veículo</strong><p className="break-words text-muted-foreground">{dateLabel(row.reserva_inicio)} · {row.endereco}</p></li>
      <li><strong>Executar serviço</strong><p className="text-muted-foreground">{dateLabel(row.inicio)} até {dateLabel(row.fim)}</p></li>
      <li><strong>Devolver veículo</strong><p className="break-words text-muted-foreground">Até {dateLabel(row.reserva_fim)} · {row.endereco_devolucao ?? row.endereco}</p></li>
    </ol>}
    {new Date(row.fim).getTime()-new Date(row.inicio).getTime()>36000000 && <p className="text-sm text-muted-foreground">Término previsto em {dateLabel(row.fim)}</p>}
    <p className="text-sm">{row.plano_id?'Plano mensal':'Lavagem avulsa'} · {row.plano_id && Number(row.valor)===0?'Incluída no ciclo':money(row.valor)}</p>
    {actions && <div className="flex flex-wrap gap-2">
      {row.status==='confirmado' && !row.entrada_real && <button type="button" className="btn secondary" disabled={actions.busy || Date.now()<new Date(row.inicio).getTime()} title={Date.now()<new Date(row.inicio).getTime()?'Disponível a partir do horário agendado':'Registrar entrada'} onClick={actions.recordEntry}>Registrar entrada</button>}
      {row.status==='confirmado' && row.entrada_real && <button type="button" className="btn" disabled={actions.busy} onClick={actions.complete}>Concluir</button>}
      {row.status==='concluido' && row.conclusao_real && <a className="btn secondary" target="_blank" rel="noopener noreferrer"
        href={whatsapp(row.telefone,`Olá, ${row.cliente}! Tudo bem? O serviço do seu veículo foi concluído.${row.retirada_devolucao?'':' Seu veículo está pronto e aguardando você no estabelecimento.'} Obrigado pela preferência!`)}>Avisar cliente no WhatsApp</a>}
      {row.status==='confirmado' && <a className="btn secondary" target="_blank" rel="noopener noreferrer" href={confirmationLink(row,businessName)}>Enviar confirmação</a>}
      <a className="btn secondary" target="_blank" rel="noopener noreferrer" href={whatsapp(row.telefone,row.status==='concluido'? `Olá, ${row.cliente}! Como foi sua experiência com a lavagem?`:`Olá, ${row.cliente}! Aqui é do lava-jato. Podemos falar sobre sua lavagem prevista para ${dateLabel(row.inicio)}?`)}>{row.status==='concluido'?'Pedir avaliação':'Enviar lembrete'}</a>
    </div>}
    {actions && ['confirmado','concluido'].includes(row.status) && Number(row.valor)>0 &&
      <BookingPaymentAction bookingId={row.id} monthly={!!row.plano_id} open={actions.openPayment}/>}
  </div>
}
