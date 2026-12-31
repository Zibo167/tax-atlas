import { annualRule } from './ruleResolver'
import { applyRate, yuan } from './fen'
import type { CnRules } from '../data'
import { estimatedQuarters, quarterlyVat, taxableAt, vatPolicy, type Transaction } from './cnVat'

type Brackets = CnRules['comprehensiveIncome']['brackets']
const positive = (n: number) => Math.max(0, n)
const cents = (n: number) => Math.round(n * 100) / 100

function band(brackets: Brackets, within: (ceiling:number) => boolean) {
  return brackets.find(row => row.max === null || within(row.max))!
}

export function annualTaxFen(taxable: bigint, rules: CnRules) {
  if (taxable <= 0n) return 0n
  const row = band(rules.comprehensiveIncome.brackets, max => taxable <= yuan(max))
  const tax = applyRate(taxable,row.rate) - yuan(row.quickDeduction)
  return tax > 0n ? tax : 0n
}

// China's quick deduction is subtracted once, even for the monthly bonus table.
function tax(base: number, brackets: Brackets, divisor = 1) {
  if (base <= 0) return 0
  const row = band(brackets,max => base <= max * divisor)
  return positive(base * row.rate - row.quickDeduction)
}

export function annualTax(taxable: number, rules: CnRules) {
  return tax(taxable, rules.comprehensiveIncome.brackets)
}

export function bonusTax(bonus: number, rules: CnRules) {
  const resolution = annualRule(rules, 'exp-cn-bonus')
  if (!resolution.applicable) throw new RangeError(resolution.reason + '请用含奖年薪合并计税。')
  return bonusTableTax(bonus, rules)
}

// Solver candidates only run after checking the annual period.
function bonusTableTax(bonus: number, rules: CnRules) {
  return tax(bonus, rules.annualBonusSeparate.monthlyBrackets, 12)
}

// Invert taxable = base - min(donation, base * cap). The donation limit
// introduces a kink even if the marginal tax rate has not changed.
export function salaryEdges(donation: number, rules: CnRules) {
  const cap = rules.smartPlanning.charityDeductionIncomeRatio
  const edges = rules.comprehensiveIncome.brackets.map(({ min }) =>
    min + (cap === 1 ? donation : Math.min(donation, min * cap / (1 - cap))))
  if (cap && donation) edges.push(donation / cap)
  return [0, ...edges]
}

// Gross wages bound the possible bonus. Taxable labor remuneration can
// affect the salary bracket but can never be converted into a bonus.
export function optimizeSalaryBonus(wages: number, base: number, rules: CnRules,
  { donation = 0, capRate = 1, current = 0, enabled = rules.annualBonusSeparate.enabled } = {}) {
  const allowed = annualRule(rules, 'exp-cn-bonus').applicable
  function evaluate(bonus: number) {
    const beforeGift = positive(base - bonus)
    const charity = cents(Math.min(donation, beforeGift * rules.smartPlanning.charityDeductionIncomeRatio))
    const taxable = cents(beforeGift - charity)
    const grossTax = cents(annualTax(taxable, rules))
    const salaryTax = Math.min(grossTax, cents(taxable * capRate))
    const separateTax = cents(bonusTableTax(bonus, rules))
    return { bonus, salary: cents(wages - bonus), taxable, charity, salaryTax, separateTax,
      hainanSaving: cents(grossTax - salaryTax), tax: cents(salaryTax + separateTax) }
  }
  let best = evaluate(0)
  if (!enabled || !wages || !allowed) return best
  // Between adjacent salary and bonus edges the objective is affine, or
  // the minimum of two affine functions under a regional cap. In either
  // case the minimum is attained at an endpoint. Include both sides of jumps.
  const candidates = [wages, current, ...salaryEdges(donation, rules).map(edge => base - edge)]
  for (const row of rules.annualBonusSeparate.monthlyBrackets) {
    if (row.max !== null) candidates.push(row.max * 12, row.max * 12 + 0.01)
  }
  for (const value of candidates) {
    const bonus = cents(value)
    if (bonus <= 0 || bonus > wages) continue
    const candidate = evaluate(bonus)
    if (candidate.tax < best.tax || (candidate.tax === best.tax && bonus < best.bonus)) best = candidate
  }
  return best
}

export interface SalaryInput {
  total: number
  bonus: number
  insurance: number
  special: number
  pension: number
  other: number
}

export function salaryBonus(input: SalaryInput, rules: CnRules) {
  const { annualBonusSeparate: bonusRule, comprehensiveIncome: income, personalPension } = rules
  const resolution = annualRule(rules, 'exp-cn-bonus')
  const total = positive(input.total)
  const pension = Math.min(positive(input.pension), personalPension.annualCap)
  const beforePension = total - income.basicDeductionAnnual - input.insurance - input.special - input.other
  const cliffs = bonusRule.monthlyBrackets.flatMap(row => row.max === null ? [] : [row.max * 12])

  function split(bonus: number, contribution: number) {
    const salaryTax = cents(annualTax(beforePension - bonus - contribution, rules))
    const separateTax = cents(bonusTableTax(bonus, rules))
    return { bonus, salary: total - bonus, salaryTax, separateTax, tax: cents(salaryTax + separateTax) }
  }

  function optimize(contribution: number) {
    const best = optimizeSalaryBonus(total, beforePension - contribution, rules, { current: input.bonus })
    return split(best.bonus, contribution)
  }

  const combined = split(0, pension)
  const current = split(resolution.applicable ? Math.min(total, positive(input.bonus)) : 0, pension)
  const optimal = optimize(pension)
  const pensionSaving = pension ? cents(optimize(0).tax - optimal.tax) : 0
  const withdrawalTax = cents(pension * personalPension.withdrawalTaxRate)
  const samples = new Set([0, total, current.bonus, optimal.bonus])
  if (resolution.applicable) {
    for (let i = 1; i < 80; i++) samples.add(Math.floor(total * i / 80))
    for (const edge of cliffs) {
      if (edge <= total) samples.add(edge)
      if (edge + 1 <= total) samples.add(edge + 1)
    }
  }
  return {
    resolution, combined, current, optimal, pension, pensionSaving, withdrawalTax,
    saving: cents(current.tax - optimal.tax),
    netPensionBenefit: cents(pensionSaving - withdrawalTax),
    curve: resolution.applicable ? [...samples].sort((a, b) => a - b).map(bonus => split(bonus, pension)) : [],
  }
}

export interface CoupleInput {
  taxableA: number
  taxableB: number
  children: number
  infants: number
  loan: 'none' | 'single' | 'both'
  medical: number
}

export function coupleAllocation(input: CoupleInput, rules: CnRules) {
  const r = rules.specialAdditionalDeductions
  const medical = Math.min(r.seriousIllnessCap, positive(input.medical - r.seriousIllnessDeductible))
  const items = [
    ...Array.from({ length: input.children }, (_, i) => ({
      name: '子女教育 ' + (i + 1), amount: r.childEducationMonthly * 12, shared: true,
    })),
    ...Array.from({ length: input.infants }, (_, i) => ({
      name: '婴幼儿照护 ' + (i + 1), amount: r.infantCareMonthly * 12, shared: true,
    })),
    { name: '首套房贷', amount: input.loan === 'none' ? 0 : r.housingLoanMonthly * 12, shared: input.loan === 'both' },
    { name: '大病医疗', amount: medical, shared: false },
  ].filter(item => item.amount > 0)
  const total = items.reduce((sum, item) => sum + item.amount, 0)
  // All paths with the same amount allocated to A have the same household
  // tax. Keep one legal assignment per subtotal to avoid exponential growth.
  let assignments = new Map<number, number[]>([[0, []]])
  for (const item of items) {
    const next = new Map<number, number[]>()
    for (const [subtotal, assignment] of assignments) {
      for (const share of item.shared ? [0, 0.5, 1] : [0, 1]) {
        const amount = cents(subtotal + item.amount * share)
        if (!next.has(amount)) next.set(amount, [...assignment, share])
      }
    }
    assignments = next
  }
  function evaluate(deductionA: number) {
    const deductionB = cents(total - deductionA)
    const taxA = cents(annualTax(input.taxableA - deductionA, rules))
    const taxB = cents(annualTax(input.taxableB - deductionB, rules))
    return { deductionA, deductionB, taxA, taxB, tax: cents(taxA + taxB) }
  }
  const allA = evaluate(total)
  const allB = evaluate(0)
  const options = [...assignments.keys()].map(evaluate).sort((a, b) => a.tax - b.tax)
  const optimal = options[0]
  function allocationFor(deductionA: number) {
    const shares = assignments.get(deductionA)!
    return items.map((item, i) => ({ ...item, shareA: shares[i] }))
  }
  return { allA, allB, optimal, allocation: allocationFor(optimal.deductionA), allocationFor, options, total,
    saving: cents(allA.tax - optimal.tax) }
}

export function businessTax(taxable: number, rules: CnRules) {
  const r = rules.individualBusiness
  const gross = tax(taxable, r.brackets)
  const resolution = annualRule(rules, 'exp-cn-indbiz')
  const relief = resolution.applicable ? tax(Math.min(taxable, r.halfReductionCap), r.brackets) * r.halfReductionFactor : 0
  return { resolution, gross, relief, tax: gross - relief }
}

export function corporateRate(rules: CnRules, eligible: boolean) {
  const r = rules.smallLowProfitEnterprise
  return annualRule(rules, 'exp-cn-slpe').applicable && eligible ? r.effectiveCitRate : r.standardCitRate
}

export function corporateTax(profit: number, rules: CnRules) {
  const r = rules.smallLowProfitEnterprise
  const overCap = profit > r.taxableIncomeCap
  const resolution = annualRule(rules, 'exp-cn-slpe')
  const rate = !overCap && resolution.applicable ? r.effectiveCitRate : r.standardCitRate
  const note = !resolution.applicable || overCap ? '标准税率情景，其他优惠另核。' : ''
  return { resolution, note, overCap, rate, tax: positive(profit) * rate }
}

export function salaryDividendMix(profit: number, existingSalary: number, rules: CnRules) {
  const r = rules.smallLowProfitEnterprise
  const base = existingSalary - rules.comprehensiveIncome.basicDeductionAnnual
  const initialTax = annualTax(base, rules)
  function evaluate(salary: number) {
    const salaryTax = annualTax(base + salary, rules) - initialTax
    const remaining = cents(profit - salary)
    const cit = corporateTax(remaining, rules)
    const dividend = positive(remaining - cit.tax)
    const dividendTax = dividend * r.dividendIitRate
    const tax = salaryTax + cit.tax + dividendTax
    return { salary, salaryTax, remaining, cit, dividend, dividendTax, tax, net: profit - tax }
  }
  const allDividend = evaluate(0)
  // Piecewise linear except at the corporate cliff. Inspect the cliff and every
  // change in the marginal salary tax, plus both endpoints of feasible salary.
  const candidates = [
    profit, profit - r.taxableIncomeCap,
    ...rules.comprehensiveIncome.brackets.map(row => row.min - base),
  ]
  let optimal = allDividend
  for (const salary of candidates) {
    if (salary <= 0 || salary > profit) continue
    const candidate = evaluate(cents(salary))
    if (candidate.tax < optimal.tax) optimal = candidate
  }
  return { allDividend, optimal, saving: allDividend.tax - optimal.tax }
}

export function smallScaleVat(quarters: number[], rules: CnRules, year = rules.taxYear) {
  const assessed = quarterlyVat(quarters, year, rules, 'ordinary_taxable_goods')
  if (!assessed.ok) throw new RangeError(assessed.reason)
  const { vat, surtax, taxableSales } = assessed
  return { vat, surtax, taxableSales }
}

export interface EntityInput {
  revenue: number
  salary: number
  costRate: number
  soleFees: number
  companyFees: number
  peakShare?: number
  year?: number
  transaction?: Transaction
}

export function entityVat(input: EntityInput, rules: CnRules) {
  return quarterlyVat(estimatedQuarters(input.revenue, input.peakShare),
    input.year ?? rules.taxYear, rules, input.transaction ?? 'ordinary_taxable_goods')
}

function quarterWeights(peakShare = 0.25) {
  const rest = (1 - peakShare) / 3
  return [peakShare, rest, rest, rest]
}

function compareIndividual(input: EntityInput, rules: CnRules) {
  const { revenue, costRate, salary, soleFees } = input
  const assessed = entityVat(input, rules)
  if (!assessed.ok) throw new RangeError(assessed.reason)
  const { vat, surtax, periods } = assessed
  // Sales exclude VAT. Output VAT is collected on top and remitted, so it is
  // not subtracted twice. The same underlying cash costs apply in every path.
  const cash = revenue * (1 - costRate)
  const base = salary - rules.comprehensiveIncome.basicDeductionAnnual
  const personalTax = annualTax(base + revenue * (1 - rules.laborRemunerationPrepayment.percentDeductionRate), rules)
    - annualTax(base, rules)
  const personal = { tax: personalTax, net: cash - personalTax }
  const profit = cash - soleFees - surtax
  const taxable = positive(profit - (salary > 0 ? 0 : rules.individualBusiness.ownerBasicDeductionAnnual))
  const soleTax = businessTax(taxable, rules)
  const sole = { ...soleTax, taxable, net: profit - soleTax.tax }
  return { personal, sole, vat, surtax, cash, periods }
}

export function compareEntities(input: EntityInput, rules: CnRules) {
  const comparison = compareIndividual(input, rules)
  const profit = comparison.cash - comparison.surtax - input.companyFees
  const company = salaryDividendMix(profit, input.salary, rules)
  return { ...comparison, company, profit }
}

export function entityCurve(input: EntityInput, rules: CnRules) {
  const max = Math.min(3_500_000, Math.floor(rules.smallScaleVat.annualSmallScaleLimit))
  if (max < 1) return { curve: [], breakEven: null }
  const step = Math.min(50_000, max)
  const weights = quarterWeights(input.peakShare)
  const { smallScaleVat: vat, individualBusiness: sole, comprehensiveIncome: inc } = rules
  // Find the first profitable whole yuan. The sign can change several times,
  // including on a VAT cliff, so one binary search over all sales is unsafe.
  const edges = new Set([1, max])
  function addEdge(value: number) {
    if (!Number.isFinite(value)) return
    for (const n of [Math.floor(value) - 1, Math.floor(value), Math.floor(value) + 1]) {
      if (n > 0 && n <= max) edges.add(n)
    }
  }
  for (const w of weights) addEdge(vat.quarterlyExemptionSales / w)
  const vatEdges = [...edges].sort((a, b) => a - b)
  for (const row of inc.brackets) {
    addEdge((row.min + inc.basicDeductionAnnual - input.salary) / (1 - rules.laborRemunerationPrepayment.percentDeductionRate))
  }
  for (const sales of vatEdges) {
    const estimated = entityVat({ ...input, revenue: sales }, rules)
    if (!estimated.ok) throw new RangeError(estimated.reason)
    const { surtax } = estimated
    const margin = 1 - input.costRate - surtax / sales
    const deductions = input.soleFees + (input.salary ? 0 : sole.ownerBasicDeductionAnnual)
    for (const threshold of [...sole.brackets.map(row => row.min), sole.halfReductionCap]) {
      addEdge((threshold + deductions) / margin)
    }
  }
  function wins(revenue: number) {
    const { personal, sole } = compareIndividual({ ...input, revenue }, rules)
    return sole.net - personal.net > 1e-8
  }
  let lo = 0
  let breakEven: number | null = null
  for (const edge of [...edges].sort((a, b) => a - b)) {
    if (!wins(edge)) {
      lo = edge
      continue
    }
    let hi = edge
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (wins(mid)) hi = mid
      else lo = mid
    }
    breakEven = hi
    break
  }
  const points = new Set(vatEdges.filter(n => n >= step))
  for (let n = step; n <= max; n += step) points.add(n)
  if (breakEven !== null && breakEven >= step) points.add(breakEven)
  const curve = [...points].sort((a, b) => a - b).map(revenue => {
    const { personal, sole, company } = compareEntities({ ...input, revenue }, rules)
    return { revenue, personal: personal.net, sole: sole.net, company: company.optimal.net }
  })
  return { curve, breakEven }
}

export interface SideInput {
  salary: number
  deductions: number
  salaryPrepaid?: number
  payments: { type: 'labor' | 'manuscript' | 'royalty'; amount: number; count: number }[]
}

export function sideSettlement(input: SideInput, rules: CnRules) {
  const r = rules.laborRemunerationPrepayment
  const base = input.salary - rules.comprehensiveIncome.basicDeductionAnnual - input.deductions
  const salaryTax = input.salaryPrepaid ?? cents(annualTax(base, rules))
  const items = input.payments.map(({ type, amount, count }) => {
    const net = amount * (1 - r.percentDeductionRate)
    const withheldBase = amount <= r.flatDeductionThreshold ? positive(amount - r.flatDeductionAmount) : net
    const perPayment = type === 'labor' ? tax(withheldBase, r.brackets)
      : type === 'manuscript' ? withheldBase * r.manuscriptDiscountFactor * r.manuscriptPrepayRate
        : withheldBase * r.royaltyPrepayRate
    return {
      type,
      prepayment: cents(perPayment) * count,
      annualIncome: net * count * (type === 'manuscript' ? r.manuscriptDiscountFactor : 1),
    }
  })
  const sideIncome = items.reduce((sum, item) => sum + item.annualIncome, 0)
  const sidePrepaid = cents(items.reduce((sum, item) => sum + item.prepayment, 0))
  const prepaid = cents(salaryTax + sidePrepaid)
  const taxDue = cents(annualTax(base + sideIncome, rules))
  return { items, sideIncome, salaryTax, sidePrepaid, prepaid, taxDue, refund: cents(prepaid - taxDue) }
}

export function aShareDividend(amount: number, months: number, rules: CnRules) {
  const r = rules.propertyAndInvestment.aShareDividendRates
  const rate = months <= r.shortHoldingMonths ? r.underOneMonth
    : months <= r.mediumHoldingMonths ? r.oneMonthToOneYear : r.overOneYear
  return { rate, tax: amount * rate, net: amount * (1 - rate) }
}

export function equityIncentive(taxableSalary: number, award: number, rules: CnRules) {
  const salaryTax = annualTax(taxableSalary, rules)
  const combined = annualTax(taxableSalary + award, rules)
  const resolution = annualRule(rules, 'exp-cn-equity')
  const separate = resolution.applicable
    ? salaryTax + annualTax(award, rules) : combined
  return { resolution, combined, separate, saving: combined - separate, salaryTax }
}

export interface RentalOptions {
  halfRelief?: boolean
  sublet?: boolean
  originalRent?: number
  otherPaidTaxes?: number
  otherSales?: number
}
export function housingRental(monthlyRent: number, repairs: number, rules: CnRules, month = 1, options: RentalOptions = {}) {
  if ([monthlyRent, repairs, options.originalRent ?? 0, options.otherPaidTaxes ?? 0, options.otherSales ?? 0].some(n=>!Number.isFinite(n) || n<0))
    throw new RangeError('住房出租金额须为非负数')
  const r = rules.propertyAndInvestment.housingRental
  // Aggregate monthly sales determine VAT liability on this rental only.
  const period = vatPolicy({ year: rules.taxYear, frequency: 'monthly', index: month }, rules)
  if (!period) throw new RangeError('请复核该月住房租赁增值税政策。')
  const vat = taxableAt(Math.round(monthlyRent * 100) + Math.round((options.otherSales ?? 0) * 100), r.monthlyVatThreshold, period.taxableWhen)
    ? cents(cents(monthlyRent) * r.reducedVatRate) : 0
  // The month-specific resolution of 2023 No.12 is shared with the VAT calculator.
  const halfApplied = !!options.halfRelief && period.halfRelief && !options.sublet
  const propertyRate = options.sublet ? 0 : r.residentialPropertyTaxRate *
    (halfApplied ? 1 - rules.smallScaleVat.sixTaxesTwoFeesReliefFactor : 1)
  const propertyTax = cents(monthlyRent * propertyRate)
  // 国税函〔2009〕639号 and 财税〔2016〕43号. Do not deduct output VAT again.
  const paidTaxes = cents(options.otherPaidTaxes ?? 0)
  const originalRent = options.sublet ? cents(options.originalRent ?? 0) : 0
  const beforeRepairs = positive(cents(monthlyRent - propertyTax - paidTaxes - originalRent))
  const repairsDeducted = cents(Math.min(repairs, r.monthlyRepairCap, beforeRepairs))
  const afterCosts = cents(beforeRepairs - repairsDeducted)
  const flat = afterCosts <= r.standardExpenseThreshold
  const taxable = cents(flat ? positive(afterCosts - r.standardFlatDeduction) : afterCosts * (1 - r.standardPercentDeduction))
  const iit = cents(taxable * r.residentialIitRate)
  return {
    halfApplied, relief: period.relief, propertyRate, originalRent, paidTaxes, afterCosts, flat, taxable,
    vat, propertyTax, iit, repairsDeducted, repairsCarried: cents(repairs - repairsDeducted),
    total: cents(vat + propertyTax + iit), assessed: monthlyRent * r.typicalComprehensiveRate,
  }
}

export function secondHandHousing(input: {
  price: number; cost: number; years: number; onlyResidence: boolean; useLegacyRate?: boolean
}, rules: CnRules) {
  const r = rules.propertyAndInvestment.secondHandHousing
  const rate = input.useLegacyRate ? r.vatLegacyLevyRate : r.vatLevyRate
  const vat = input.years >= r.vatExemptHoldingYears ? 0 : input.price * rate / (1 + rate)
  const netPrice = input.price - vat
  const exempt = r.fiveYearOnlyResidenceExempt && input.years >= r.onlyResidenceExemptYears && input.onlyResidence
  const gain = positive(netPrice - input.cost)
  const iit = exempt ? 0 : gain * r.iitNetGainRate
  const assessedLow = exempt ? 0 : netPrice * r.typicalAssessedRate
  const assessedHigh = exempt ? 0 : netPrice * r.upperAssessedRate
  return { rate, vat, netPrice, gain, exempt, iit, assessedLow, assessedHigh, total: iit + vat }
}

export interface ForeignIncome {
  country: string
  gains: number
  dividends: number
  paid: number
}

export function foreignTaxCredit(entries: ForeignIncome[], rules: CnRules) {
  const totals = new Map<string, { income: number; paid: number }>()
  for (const entry of entries) {
    const country = entry.country.trim().toUpperCase()
    const row = totals.get(country) ?? { income: 0, paid: 0 }
    row.income += positive(entry.gains) + positive(entry.dividends)
    row.paid += positive(entry.paid)
    totals.set(country, row)
  }
  const countries = [...totals].map(([country, { income, paid }]) => {
    const limit = cents(income * rules.propertyAndInvestment.foreignIncomeIitRate)
    const credit = Math.min(limit, paid)
    return { country, income, paid, limit, credit, due: cents(limit - credit), carry: cents(paid - credit) }
  })
  function sum(key: 'limit' | 'credit' | 'due' | 'carry') {
    return cents(countries.reduce((sum, row) => sum + row[key], 0))
  }
  return { countries, limit: sum('limit'), credit: sum('credit'), due: sum('due'), carry: sum('carry') }
}
