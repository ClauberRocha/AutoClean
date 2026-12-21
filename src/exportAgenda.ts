import writeExcelFile, {type Row} from 'write-excel-file/browser'
import {bookingTime, bookingStatusLabels, day, type Booking} from './data'
import {paymentStatusLabels} from './payments'

export function downloadAgenda(rows:Booking[], washers:{id:string;nome:string}[], period:string){
  const names=new Map(washers.map(w=>[w.id,w.nome]))
  const header=['Data','Início','Fim','Cliente','Telefone','Placa','Modelo','Serviço','Bairro','Status','Lavador','Pagamento','Valor (R$)']
  const data:Row[]=[header.map(value=>({value,fontWeight:'bold',backgroundColor:'#116848',color:'#FFFFFF'}))]
  for(const row of rows){
    const payment=Array.isArray(row.cobrancas)?row.cobrancas[0]:row.cobrancas
    data.push([
      day(new Date(row.inicio)).split('-').reverse().join('/'),bookingTime(row.inicio),bookingTime(row.fim),
      row.cliente,row.telefone,row.placa_veiculo??'',row.modelo_veiculo??'',row.servicos.nome,row.bairros.nome,
      bookingStatusLabels[row.status],names.get(row.lavador_id??'')??'',
      row.status==='cancelado'?'Cancelado':payment?paymentStatusLabels[payment.status]:row.plano_id && !Number(row.valor)?'Incluída no plano':'',
      {value:Number(row.valor),format:'#,##0.00'}
    ])
  }
  return writeExcelFile(data,{sheet:'Agenda',stickyRowsCount:1,autoFilter:{from:{row:1,column:1},to:{row:data.length,column:header.length}},
    columns:[15,11,11,32,20,14,24,36,24,19,26,23,17].map(width=>({width}))})
    .toFile('Agenda-'+period.slice(0,10)+'-a-'+period.slice(10)+'.xlsx')
}
