import { useMemo } from 'react'
import { computeSubscriptionCycle, computePackageCreditCycle, computePackageValidityEnd, BillingType, clampPreferredDay } from '@/lib/cycle-utils'

export interface SubscriptionPreviewInput {
  planCycleInDays: number
  preferredRenewalDay?: number | null
  cycleStart?: Date | string | number
}

export interface PackagePreviewInput {
  billingType: BillingType
  preferredRenewalDay?: number | null
  creditCycleInDays?: number | null
  validDays?: number | null
  cycleStart?: Date | string | number
}

export interface CyclePreviewResult {
  start: Date
  end: Date | null
  alignedPreferred: boolean
  validityEnd?: Date | null
  type: 'subscription' | 'package'
}

export function useSubscriptionCyclePreview(input: SubscriptionPreviewInput): CyclePreviewResult {
  return useMemo(() => {
    const preferredDay = clampPreferredDay(input.preferredRenewalDay)
    const { start, end, alignedPreferred } = computeSubscriptionCycle({
      planCycleInDays: input.planCycleInDays,
      preferredRenewalDay: preferredDay,
      cycleStart: input.cycleStart
    })
    return { start, end, alignedPreferred, type: 'subscription' }
  }, [input.planCycleInDays, input.preferredRenewalDay, input.cycleStart])
}

export function usePackageCyclePreview(input: PackagePreviewInput): CyclePreviewResult {
  return useMemo(() => {
    const preferredDay = clampPreferredDay(input.preferredRenewalDay)
    const credit = computePackageCreditCycle({
      billingType: input.billingType,
      preferredRenewalDay: preferredDay,
      creditCycleInDays: input.creditCycleInDays || undefined,
      cycleStart: input.cycleStart
    })
    const validityEnd = computePackageValidityEnd({
      billingType: input.billingType,
      validDays: input.validDays || undefined,
      preferredRenewalDay: preferredDay,
      cycleStart: input.cycleStart
    })
    return { start: credit.start, end: credit.end, alignedPreferred: credit.alignedPreferred, validityEnd, type: 'package' }
  }, [input.billingType, input.preferredRenewalDay, input.creditCycleInDays, input.validDays, input.cycleStart])
}
