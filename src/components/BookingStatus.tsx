import { Badge } from './ui/badge'
import { bookingStatusLabels } from '../data'

const statusColors:Record<string,string>={
  pendente:'bg-orange-200 text-orange-950 hover:bg-orange-200',
  confirmado:'bg-green-200 text-green-950 hover:bg-green-200',
  cancelado:'bg-red-600 text-white hover:bg-red-600',
}

export function BookingStatus({status}:{status:string}) {
  return <Badge className={`rounded-full px-3 py-1 text-sm font-medium ${statusColors[status] ?? 'bg-accent text-accent-foreground hover:bg-accent'}`}>{bookingStatusLabels[status]}</Badge>
}
