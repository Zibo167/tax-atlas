import type { comparisons } from '../data'

export interface ResidencyInput {
  chinaDays: number
  usDays: number
  usPrior: number
  usPrior2: number
  ukDays: number
  chinaDomicile: boolean
  f1Exempt: boolean
  ukArriver: boolean
}

export function assessResidency(input: ResidencyInput) {
  const { chinaDays, usDays, usPrior, usPrior2, ukDays, chinaDomicile, f1Exempt, ukArriver } = input
  // Compare integer sixths before formatting. F-1 excludes qualifying days
  // from SPT, but §871(a)(2) separately counts actual current-year days.
  const sixths = 6 * usDays + 2 * usPrior + usPrior2
  const chinaResident = chinaDomicile || chinaDays >= 183
  const usResident = !f1Exempt && usDays >= 31 && sixths >= 183 * 6
  const ukAutomatic = ukDays >= 183
  return {
    chinaResident, usResident, reviewRequired: chinaResident && usResident,
    checkSixYears: !chinaDomicile && chinaDays >= 183,
    weightedDays: sixths / 6,
    sptDays: f1Exempt ? 0 : sixths / 6,
    capitalGainsWarning: f1Exempt && usDays >= 183,
    ukAutomatic,
    checkFig: ukAutomatic && ukArriver,
  }
}

export type Treaty = typeof comparisons.treatyLookup[number]
export type Ownership = keyof Treaty['dividendRates']

export function withholdingRates(treaty: Treaty, ownership: Ownership) {
  // treatyLookup supplies one domestic benchmark per corridor. The UI
  // identifies the scope of that comparison for each source jurisdiction.
  const statutory = treaty.statutoryDividend
  const rate = (label: string, treatyRate: number) => ({
    label, statutory, treatyRate,
    savingsPoints: Math.round((statutory - treatyRate) * 10_000) / 100,
  })
  return [
    rate('股息', treaty.dividendRates[ownership]),
    rate('利息', treaty.interestRate),
    rate('特许权使用费', treaty.royaltyRate),
    rate('设备特许权使用费', treaty.royaltyEquipmentRate),
  ]
}
