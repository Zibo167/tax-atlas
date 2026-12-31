import type { CnRules } from '../data'
import { cnRule } from './ruleResolver'

export const transactions = {
  ordinary_taxable_goods: '普通应税货物或服务',
  real_estate_rental: '出租不动产',
  real_estate_sale: '销售不动产',
  land_use_transfer: '转让土地使用权',
  other: '其他或混合交易',
}
export type Transaction = keyof typeof transactions
export type Frequency = 'monthly' | 'quarterly'
export type VatPeriod = { year: number, frequency: Frequency, index: number }
export const ordinarySale = {
  taxpayer: 'small_scale', transaction: 'ordinary_taxable_goods', invoice: 'ordinary_only',
  amountType: 'excluding_vat', eligibleForReducedRate: true, otherRelief: false,
} as const
type VatInput = VatPeriod & {
  sales: number
  taxpayer: 'small_scale' | 'general'
  transaction: Transaction
  invoice: 'ordinary_only' | 'special'
  amountType: 'excluding_vat' | 'including_vat'
  eligibleForReducedRate: boolean | null
  otherRelief: boolean
}

export function vatPolicy({ year, frequency, index }: VatPeriod, rules: CnRules) {
  if (frequency !== 'monthly' && frequency !== 'quarterly') return null
  const months = frequency === 'quarterly' ? 3 : 1
  if (!Number.isInteger(year) || year < 1000 || year > 9999 ||
      !Number.isInteger(index) || index < 1 || index * months > 12) return null
  const first = year + '-' + String((index - 1) * months + 1).padStart(2, '0') + '-01'
  const last = new Date(Date.UTC(year, index * months, 0)).toISOString().slice(0, 10)
  const r = rules.smallScaleVat
  // A local expiry edit can shorten the simulation, never extend published coverage.
  const policy = [r.historical, r].find(p => first >= p.effectiveFrom && last <= p.effectiveTo)
  const period = { from: first, to: last }
  const resolution = cnRule(rules, 'exp-cn-smallvat', period)
  const relief = cnRule(rules, 'exp-cn-slpe', period)
  if (!policy || !resolution.applicable || relief.status === 'pending_review') return null
  return {
    resolution, relief, halfRelief: relief.applicable && r.sixTaxesTwoFeesHalfRelief,
    threshold: frequency === 'quarterly' ? r.quarterlyExemptionSales : r.monthlyExemptionSales,
    taxableWhen: policy.taxableWhen, basis: policy.docNumber, rate: r.reducedRate,
    from: policy.effectiveFrom, to: resolution.effectiveTo,
  }
}

export function taxableAt(salesFen: number, threshold: number, comparison: string) {
  const thresholdFen = Math.round(threshold * 100)
  return comparison === '>=' ? salesFen >= thresholdFen : salesFen > thresholdFen
}

export function vatForPeriod(input: VatInput, rules: CnRules) {
  const review = (reason: string) => ({ ok: false, reason } as const)
  const policy = vatPolicy(input, rules)
  if (!policy) return review('该所属期超出已核实或本地设定的适用期间，请复核起征点和征收率。')
  if (input.transaction !== 'ordinary_taxable_goods') {
    return review(transactions[input.transaction] + '超出本工具范围，不套用普通交易的减按 1% 规则，请单独核实。')
  }
  if (input.taxpayer !== 'small_scale' || input.invoice !== 'ordinary_only' ||
      input.amountType !== 'excluding_vat' || input.eligibleForReducedRate !== true || input.otherRelief !== false) {
    return review('仅估算小规模纳税人普通应税交易，限不含税销售额、仅开普票、符合减征且无其他增值税优惠。')
  }
  const r = rules.smallScaleVat
  const salesFen = Math.round(input.sales * 100)
  if (!Number.isSafeInteger(salesFen) || input.sales < 0 || salesFen > Math.round(r.annualSmallScaleLimit * 100)) {
    return review('请核实不含税销售额及小规模纳税人身份。')
  }
  const taxable = taxableAt(salesFen, policy.threshold, policy.taxableWhen)
  const vatFen = taxable ? Math.round(salesFen * policy.rate) : 0
  // 财税〔2016〕12号第一条 uses inclusive limits independent of the VAT draft thresholds.
  const educationExempt = salesFen <= (input.frequency === 'monthly' ? 10_000_000 : 30_000_000)
  const combined = educationExempt ? Math.min(r.cityMaintenanceRate, r.surtaxCombinedRate) : r.surtaxCombinedRate
  const factor = policy.halfRelief ? 1 - r.sixTaxesTwoFeesReliefFactor : 1
  const surtaxFen = Math.round(vatFen * combined * factor)
  return { ok: true, policy, sales: salesFen / 100, taxable, educationExempt, vatFen, surtaxFen,
    vat: vatFen / 100, surtax: surtaxFen / 100 } as const
}

// Assign residual fen once, in period order. Even a one-fen remainder can
// change how many quarters cross the threshold.
export function estimatedQuarters(annual: number, peakShare = 0.25) {
  const total = Math.round(annual * 100)
  const peak = Math.max(Math.ceil(total / 4), Math.round(total * peakShare))
  const rest = total - peak
  return [peak, ...[0, 1, 2].map(i => Math.floor(rest / 3) + Number(i < rest % 3))].map(n => n / 100)
}

export function quarterlyVat(quarters: number[], year: number, rules: CnRules, transaction: Transaction) {
  const periods = []
  let vat = 0, surtax = 0, taxableSales = 0
  if (!quarters.length || quarters.length > 4) return { ok: false, reason: '请提供同一年度的季度销售额。' } as const
  for (const [i, sales] of quarters.entries()) {
    const p = vatForPeriod({ ...ordinarySale, transaction, year, frequency: 'quarterly', index: i + 1, sales }, rules)
    if (!p.ok) return p
    periods.push(p)
    vat += p.vatFen
    surtax += p.surtaxFen
    if (p.taxable) taxableSales += Math.round(p.sales * 100)
  }
  if (quarters.reduce((sum, n) => sum + Math.round(n * 100), 0) > Math.round(rules.smallScaleVat.annualSmallScaleLimit * 100)) {
    return { ok: false, reason: '超出小规模纳税人销售额范围，请按实际增值税身份复核。' } as const
  }
  return { ok: true, periods, vat: vat / 100, surtax: surtax / 100, taxableSales: taxableSales / 100 } as const
}
