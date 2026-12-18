export type CommissionType = 'percentual' | 'fixa'

export type WasherRule = { comissao: number; comissao_tipo: CommissionType | string }

const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

/** Comissão de um serviço: % sobre o valor do serviço, ou valor fixo por serviço realizado. */
export function commissionFor(washer: WasherRule, serviceValue: number) {
  const rate = Number(washer.comissao) || 0
  const value = Number(serviceValue) || 0
  if (value <= 0 || rate <= 0) return 0
  return washer.comissao_tipo === 'fixa' ? cents(rate) : cents(value * rate / 100)
}

export type CommissionJob = { id: string; lavador_id: string; valor: number; inicio: string }

export type WasherSummary<W> = {
  washer: W
  services: number
  base: number
  total: number
  /** Serviços feitos hoje (data local do negócio) — disponíveis ao lavador que recebe no mesmo dia. */
  today: number
}

/** Agrupa os serviços concluídos por lavador e soma a comissão. */
export function summarizeCommissions<W extends WasherRule & { id: string }>(washers: W[], jobs: CommissionJob[], todayKey: string, dayOf: (iso: string) => string) {
  return washers.map<WasherSummary<W>>(washer => {
    const mine = jobs.filter(job => job.lavador_id === washer.id)
    return {
      washer,
      services: mine.length,
      base: cents(mine.reduce((sum, job) => sum + Number(job.valor), 0)),
      total: cents(mine.reduce((sum, job) => sum + commissionFor(washer, Number(job.valor)), 0)),
      today: cents(mine.filter(job => dayOf(job.inicio) === todayKey).reduce((sum, job) => sum + commissionFor(washer, Number(job.valor)), 0)),
    }
  })
}
