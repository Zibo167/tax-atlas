import type { comparisons } from '../data'

export type Fact = 'yes' | 'no' | 'unknown'
export interface ResidencyInput {
  chinaDays: number
  usDays: number
  usPrior: number
  usPrior2: number
  ukDays: number
  chinaDomicile: boolean
  f1Exempt: boolean
  usCitizen?: Fact
  greenCard?: Fact
  excludedDays?: number[]
  closerConnection?: boolean
  tieBreaker?: boolean
  ukArriver: boolean
}

export function assessResidency(input: ResidencyInput) {
  const { chinaDays, usDays, usPrior, usPrior2, ukDays, chinaDomicile, f1Exempt, ukArriver } = input
  // Compare integer sixths before formatting. F-1 excludes qualifying days
  // from SPT, but §871(a)(2) separately counts actual current-year days.
  const sixths = 6 * usDays + 2 * usPrior + usPrior2
  const chinaResident = chinaDomicile || chinaDays >= 183
  const physical=[usDays,usPrior,usPrior2]
  const excluded=f1Exempt ? input.excludedDays ?? physical : [0,0,0]
  if(excluded.length!==3 || physical.some((days,i)=>!Number.isInteger(excluded[i]) || excluded[i]<0 || excluded[i]>days))
    throw new RangeError('豁免天数须在对应年度实际停留天数以内')
  const counted=physical.map((days,i)=>days-excluded[i])
  const eligibleSixths=6*counted[0]+2*counted[1]+counted[2]
  const sptTriggered=counted[0]>=31 && eligibleSixths>=183*6
  const byStatus=input.usCitizen==='yes' || input.greenCard==='yes'
  const foreign=input.usCitizen==='no' && input.greenCard==='no'
  const usResident=byStatus || sptTriggered
  const reviewException=!!input.closerConnection && !byStatus && sptTriggered && counted[0]<183
  const usStatus=byStatus ? 'resident' : reviewException ? 'pending' :
    sptTriggered ? 'resident' : foreign ? 'nonresident' : 'pending'
  const ukAutomatic = ukDays >= 183
  return {
    chinaResident, usResident, reviewRequired: chinaResident && usResident,
    checkSixYears: !chinaDomicile && chinaDays >= 183,
    weightedDays: sixths / 6,
    sptDays:eligibleSixths / 6, counted, sptTriggered, byStatus, usStatus, reviewException,
    treatyReview:!!input.tieBreaker || (chinaResident && usResident),
    capitalGainsWarning: f1Exempt && !usResident && usDays >= 183,
    ukAutomatic,
    checkFig: ukAutomatic && ukArriver,
  }
}

export type Treaty = typeof comparisons.treatyLookup[number]
export type Ownership = keyof Treaty['dividendRates']

/** @deprecated Historical corporate benchmark only. Use withholdingComparison for new lookups. */
export function withholdingRates(treaty: Treaty, ownership: Ownership) {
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
