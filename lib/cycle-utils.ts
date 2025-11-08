import { getBrazilEndOfDay } from '@/lib/timezone'

export type BillingType = 'RECURRING' | 'PREPAID'

export function clampPreferredDay(day?: any): number | undefined {
  const n = Number(day)
  if (!Number.isFinite(n)) return undefined
  if (n < 1 || n > 31) return undefined
  return Math.floor(n)
}

function toDate(input?: Date | string | number): Date {
  if (input instanceof Date) return input
  if (typeof input === 'string' || typeof input === 'number') {
    const d = new Date(input)
    if (!isNaN(d.getTime())) return d
  }
  return new Date()
}

export function nextOccurrenceOfDay(base: Date, day: number): Date {
  const d = new Date(base)
  const year = d.getFullYear()
  const month = d.getMonth()
  if (d.getDate() < day) {
    return new Date(year, month, day, 0, 0, 0, 0)
  }
  return new Date(year, month + 1, day, 0, 0, 0, 0)
}

export function nextMonthPreferredDay(base: Date, day: number): Date {
  const d = new Date(base)
  let year = d.getFullYear()
  let month = d.getMonth() + 1
  if (month > 11) { month = 0; year += 1 }
  const lastDayNextMonth = new Date(year, month + 1, 0).getDate()
  const dayClamped = Math.min(Math.max(1, Math.floor(day)), lastDayNextMonth)
  const dt = new Date(year, month, dayClamped, 23, 59, 59, 999)
  return getBrazilEndOfDay(dt)
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
}

export function computeSubscriptionCycle(args: {
  planCycleInDays: number
  preferredRenewalDay?: number
  cycleStart?: Date | string | number
}): { start: Date; end: Date; alignedPreferred: boolean } {
  const { planCycleInDays, preferredRenewalDay } = args
  const start = toDate(args.cycleStart)

  if (preferredRenewalDay != null && Number.isFinite(Number(preferredRenewalDay))) {
    const base = addDays(start, planCycleInDays)
    const nextPref = nextOccurrenceOfDay(base, Math.floor(Number(preferredRenewalDay)))
    const dayBefore = new Date(nextPref)
    dayBefore.setDate(dayBefore.getDate() - 1)
    const end = getBrazilEndOfDay(dayBefore)
    return { start, end, alignedPreferred: true }
  }

  const end = addDays(start, planCycleInDays)
  return { start, end, alignedPreferred: false }
}

export function computePackageCreditCycle(args: {
  billingType: BillingType
  preferredRenewalDay?: number
  creditCycleInDays?: number
  cycleStart?: Date | string | number
}): { start: Date; end: Date; alignedPreferred: boolean } {
  const { billingType } = args
  const creditCycleInDays = Number.isFinite(Number(args.creditCycleInDays)) && Number(args.creditCycleInDays) > 0
    ? Math.floor(Number(args.creditCycleInDays))
    : 30
  const preferredRenewalDay = clampPreferredDay(args.preferredRenewalDay)
  const start = toDate(args.cycleStart)

  if (billingType === 'RECURRING' && preferredRenewalDay != null) {
    const end = nextMonthPreferredDay(start, preferredRenewalDay)
    return { start, end, alignedPreferred: true }
  }

  const end = addDays(start, creditCycleInDays)
  return { start, end, alignedPreferred: false }
}

// Opcional: validade de pacote PREPAID (se aplicável ao produto)
export function computePackageValidityEnd(args: {
  billingType: BillingType
  validDays?: number | null
  preferredRenewalDay?: number
  cycleStart?: Date | string | number
}): Date | null {
  const { billingType } = args
  if (billingType === 'RECURRING') return null
  const validDays = Number.isFinite(Number(args.validDays)) && Number(args.validDays) > 0
    ? Math.floor(Number(args.validDays))
    : 0
  if (!validDays) return null
  const start = toDate(args.cycleStart)
  return addDays(start, validDays)
}
