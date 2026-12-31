import { assessAccounts, type Account, type AccountFacts } from './accountEligibility'
import type us2027 from '../../data/rules/us-2027.json'
import type { UsRules } from '../data'

export type FilingStatus = keyof UsRules['federal']['standardDeduction']
export type State = keyof UsRules['states']
type Bracket = { min: number; max: number | null; rate: number }

const positive = (n: number) => Math.max(0, n)

// Intersection of a taxable interval (bottom, top] with each marginal band.
// Keep full precision when accumulating tax and compounding reinvested returns.
function layers(bands: Bracket[], top: number, bottom = 0) {
  return bands.map(({ min, max, rate }) => {
    const amount = positive(Math.min(top, max ?? Infinity) - Math.max(bottom, min))
    return { rate, amount, tax: amount * rate }
  })
}

function progressive(bands: Bracket[], taxable: number) {
  return layers(bands, taxable).reduce((sum, band) => sum + band.tax, 0)
}

// IT-201 worksheets 1, 7 and 12 start at the fourth (joint) or fifth
// (single and HoH) rate. NY AGI controls the fraction, taxable income the tax.
function nyRecapture(ny: UsRules['states']['NY'], status: FilingStatus, agi: number, taxable: number, base: number) {
  const { highIncomeRecaptureAgi: start, recapturePhaseInBand: width } = ny
  if (agi <= start || !taxable) return 0
  const bands = ny.brackets[status]
  const last = bands.at(-1)!
  // Worksheets 6, 11 and 16 apply the final rate immediately, based on AGI.
  if (agi > last.min) return positive(taxable * last.rate - base)

  function phase(threshold: number) {
    const ratio = Math.min(1, positive(agi - threshold) / width)
    return Math.round(ratio * 10_000) / 10_000
  }
  const first = status === 'mfj' ? 3 : 4
  const initialIncome = Math.min(taxable, bands[first].max!)
  const initialTax = initialIncome === taxable ? base : progressive(bands, initialIncome)
  let recapture = positive(initialIncome * bands[first].rate - initialTax) * phase(start)
  // A higher bracket adds only its rate increase on income below its floor.
  // Derive each increment from the active rules so Studio edits carry through.
  for (let i = first + 1; i < bands.length && taxable > bands[i].min; i++) {
    const { min, rate } = bands[i]
    recapture += min * positive(rate - bands[i - 1].rate) * phase(Math.max(start, min))
  }
  return recapture
}

export interface Investment {
  status: FilingStatus
  // Ordinary income after federal adjustments but before the standard deduction.
  income: number
  shortGain: number
  longGain: number
  ordinaryDividends: number // non-qualified portion only
  qualifiedDividends: number
  hsaAddback?: number
  magiAdjustment?: number
}

type FederalInput = Omit<Investment, 'status'> & { status: FilingStatus | 'mfs' }

function federalBands(rules: UsRules, status: FederalInput['status']) {
  const { federal } = rules
  if (status === 'mfs') {
    if (rules.taxYear !== 2027 || !('mfs' in federal.standardDeduction)) throw new RangeError('该年度 MFS 参数待核。')
    const f = federal as typeof us2027.federal
    return { deduction: f.standardDeduction.mfs, ordinary: f.ordinaryBrackets.mfs,
      gains: f.ltcgBrackets.mfs, threshold: f.niit.thresholds.mfs }
  }
  return { deduction: federal.standardDeduction[status], ordinary: federal.ordinaryBrackets[status],
    gains: federal.ltcgBrackets[status], threshold: federal.niit.thresholds[status] }
}

export function federalTax(rules: UsRules, input: FederalInput) {
  const { status, income, shortGain, longGain, ordinaryDividends, qualifiedDividends } = input
  const { deduction, ordinary: ordinaryBands, gains: bands, threshold } = federalBands(rules, status)
  const ordinary = income + shortGain + ordinaryDividends
  const preferential = longGain + qualifiedDividends
  const agi = ordinary + preferential
  const magi = agi + (input.magiAdjustment ?? 0)
  const netInvestment = shortGain + ordinaryDividends + preferential
  const ordinaryTaxable = positive(ordinary - deduction)
  // Unused standard deduction shelters preferential income before stacking.
  const taxable = positive(agi - deduction)
  const ordinaryTax = progressive(ordinaryBands, ordinaryTaxable)
  const stack = layers(bands, taxable, ordinaryTaxable)
  const ltcgTax = stack.reduce((sum, band) => sum + band.tax, 0)
  const zeroLimit = bands.find(b => b.rate !== 0)?.min ?? Infinity
  const zeroHeadroom = positive(zeroLimit - taxable)
  const harvestingRoom = zeroHeadroom + positive(deduction - agi)
  const niitBase = Math.min(netInvestment, positive(magi - threshold))
  const niitTax = niitBase * rules.federal.niit.rate
  return {
    deduction, threshold, agi, magi, netInvestment, ordinaryTaxable, ordinaryTax, stack, ltcgTax,
    zeroHeadroom, harvestingRoom, niitBase, niitTax,
    total: ordinaryTax + ltcgTax + niitTax,
  }
}

export function stateTax(rules: UsRules, state: State, status: FilingStatus,
  agi: number, longGain: number, hsaAddback = 0) {
  const { CA, NY, NYC, WA } = rules.states
  const stateRules = rules.states[state === 'NYC' ? 'NY' : state]
  const addback = rules.states[state].hsaStateTaxConformity ? 0 : hsaAddback
  let taxable = 0, base = 0, surcharge = 0, local = 0, recapture = 0
  // CA, DE and NY include long gains in AGI. NYC adds a local tax on the NY base.
  if ('brackets' in stateRules) {
    taxable = positive(agi + addback - stateRules.standardDeduction[status])
    base = progressive(stateRules.brackets[status], taxable)
  }
  switch (state) {
    case 'CA':
      surcharge = positive(taxable - CA.surchargeThreshold) * CA.surchargeRate
      break
    case 'NY':
    case 'NYC':
      recapture = nyRecapture(NY, status, agi + addback, taxable, base)
      surcharge = recapture
      if (state === 'NYC') local = progressive(NYC.localBrackets[status], taxable)
      break
    case 'WA':
      taxable = positive(longGain - WA.ltcgStandardDeduction)
      base = taxable * WA.ltcgBaseRate
      surcharge = positive(taxable - WA.ltcgSurtaxThreshold) * WA.ltcgSurtaxRate
      break
  }
  return { state, reviewStatus: rules.taxYear === 2027 ? 'pending_review' : 'historical',
    referenceYear: 2026, taxable, base, surcharge, local, recapture, total: base + surcharge + local }
}

export function investmentTax(rules: UsRules, input: Investment) {
  const federal = federalTax(rules, input)
  const comparisons = (Object.keys(rules.states) as State[]).map(state => {
    const jurisdiction = stateTax(rules, state, input.status, federal.agi, input.longGain, input.hsaAddback)
    const totalTax = federal.total + jurisdiction.total
    return { ...jurisdiction, totalTax, net: federal.agi - totalTax }
  })
  return { federal, comparisons }
}

export interface Harvest {
  shortGain: number
  shortLoss: number // losses entered as positive magnitudes
  longGain: number
  longLoss: number
  ordinaryRate: number
  ltcgRate: number
  mfs: boolean
  availableOrdinary?: number
}

export function harvestLosses(rules: UsRules, input: Harvest) {
  const { shortGain, shortLoss, longGain, longLoss, ordinaryRate, ltcgRate, mfs } = input
  const limits = rules.federal.lossHarvesting
  const shortNet = shortGain - shortLoss
  const longNet = longGain - longLoss
  const shortAgainstLong = Math.min(positive(-shortNet), positive(longNet))
  const longAgainstShort = Math.min(positive(-longNet), positive(shortNet))
  const shortAfter = shortNet + shortAgainstLong - longAgainstShort
  const longAfter = longNet + longAgainstShort - shortAgainstLong
  const cap = mfs ? limits.ordinaryIncomeOffsetCapMfs : limits.ordinaryIncomeOffsetCap
  const ordinaryOffset = Math.min(cap, positive(-shortAfter - longAfter), input.availableOrdinary ?? Infinity)
  // Schedule D carryover worksheet uses short-term losses against ordinary income first.
  const shortCarry = positive(-shortAfter - ordinaryOffset)
  const longCarry = positive(-longAfter - positive(ordinaryOffset - positive(-shortAfter)))
  const before = shortGain * ordinaryRate + longGain * ltcgRate
  const after = (positive(shortAfter) - ordinaryOffset) * ordinaryRate + positive(longAfter) * ltcgRate
  return {
    shortNet, longNet, shortAfter, longAfter, crossed: shortAgainstLong + longAgainstShort,
    ordinaryOffset, shortCarry, longCarry, carryforward: shortCarry + longCarry,
    before, after, saved: before - after,
  }
}

export interface AccountPlan extends AccountFacts {
  budget: number
  years: number
  recurring: boolean
  growth: number // price appreciation, excluding dividends
  yieldRate: number
  income: number
  status: FilingStatus
  state: State
  retirementRate: number // combined federal and state ordinary rate
}

// Use the actual tax on the top slice of wages for the contribution budget.
// Without a budget, return rates on the next dollar for editable preset values.
export function accountRates(rules: UsRules, input: Pick<AccountPlan, 'income' | 'status' | 'state'>, budget = 0) {
  const { income, status, state } = input
  const { federal } = rules
  const low = positive(income - budget)
  const high = budget ? income : income + 1
  const deduction = federal.standardDeduction[status]
  const tax = (wages: number) => progressive(federal.ordinaryBrackets[status], positive(wages - deduction))
  const ordinary = (tax(high) - tax(low)) / (budget || 1)
  const qualified = income < deduction ? 0 : federal.ltcgBrackets[status]
    .find(b => b.max === null || b.max > income - deduction)?.rate ?? 0
  const stateRate = (stateTax(rules, state, status, high, 0).total
    - stateTax(rules, state, status, low, 0).total) / (budget || 1)
  const hsaRate = rules.states[state].hsaStateTaxConformity ? 0 : stateRate
  return { ordinary, qualified, stateRate, hsaRate }
}

// Carry the basis forward with reinvested *net* dividends. Only price gains
// face liquidation tax. Each year's sale is hypothetical, never reinvested.
function position() {
  return { balance: 0, basis: 0, dividendTax: 0 }
}

function grow(p: ReturnType<typeof position>, deposit: number, growth: number, yieldRate: number, tax: number) {
  const start = p.balance + deposit
  const dividend = start * yieldRate
  p.balance = positive(start * (1 + growth) + dividend - tax)
  p.basis += deposit + dividend - tax
  p.dividendTax += tax
  return positive(p.balance - p.basis)
}

export interface TaxLot {
  acquired: string
  kind: 'deposit' | 'dividend'
  basis: number
  shares: number
}

// Pub. 544 counts from the following day. An anniversary sale is still short.
function anniversaryDay(day: string) {
  const year = Number(day.slice(0, 4)) + 1
  return year + (day.endsWith('02-29') ? '-02-28' : day.slice(4))
}

function checkDay(day: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(Date.parse(day)) ||
    !new Date(day).toISOString().startsWith(day)) throw new RangeError('无效交易日期')
}

// Simulate a FIFO sale without consuming lots on the next hypothetical year end.
export function sellTaxLots(lots: readonly TaxLot[], sold: string, price: number, shares?: number,
  mode: AccountPlan['saleMode'] = 'yearEnd') {
  checkDay(sold)
  if (!Number.isFinite(price) || price < 0 || (shares !== undefined && (!Number.isFinite(shares) || shares < 0)))
    throw new RangeError('无效售价或份额')
  let left = shares ?? Infinity
  let shortGain = 0, longGain = 0
  const remaining: TaxLot[] = []
  const realized = []
  for (const lot of [...lots].sort((a, b) => a.acquired.localeCompare(b.acquired))) {
    checkDay(lot.acquired)
    if (lot.acquired > sold || !(lot.shares > 0) || !Number.isFinite(lot.shares) ||
        !Number.isFinite(lot.basis) || lot.basis < 0) throw new RangeError('无效税批')
    const quantity = Math.min(lot.shares, left)
    const basis = lot.basis * (quantity / lot.shares)
    if (quantity < lot.shares) remaining.push({ ...lot, shares: lot.shares - quantity, basis: lot.basis - basis })
    if (!quantity) continue
    left -= quantity
    const long = mode === 'longTerm' || sold > anniversaryDay(lot.acquired)
    const gain = quantity * price - basis
    if (long) longGain += gain
    else shortGain += gain
    realized.push({ ...lot, shares: quantity, basis, gain, term: long ? 'LTCG' : 'STCG' })
  }
  if (shares !== undefined && left > 1e-9) throw new RangeError('卖出份额超过持仓')
  return { shortGain, longGain, realized, remaining }
}

export const saleLabels = {
  yearEnd: '各年末变现 · 持有不超过 1 年按 STCG，超过 1 年按 LTCG',
  longTerm: '假设满 1 年后再卖出（非当年年末变现）',
}

// The v3.0.1 multi-year export used a theoretical all-long schedule.
// Keep only its deprecated annual column for old consumers. Eligibility,
// rankings and yearEnds always use the current model, even for old inputs.
const legacyFields = new Set(['income', 'budget', 'years', 'recurring', 'yieldRate', 'growth', 'state', 'status', 'retirementRate'])
type Projection = ReturnType<typeof calculateProjection>
type Schedule = Projection & { annual: Projection['yearEnds']; legacy: boolean }
type HistoricalSchedule = Omit<Schedule, 'annual'> & {
  annual: (Projection['yearEnds'][number] & Record<Account | 'traditional', number>)[]
}

export function projectAccounts(rules: UsRules, input: AccountPlan & ({ accountMode: string } | { saleMode: string } | { earnedIncome: number })): Schedule
/** @deprecated For unversioned multi-year plans use yearEnds in place of annual. */
export function projectAccounts(rules: UsRules, input: AccountPlan): HistoricalSchedule
export function projectAccounts(rules: UsRules, input: AccountPlan): Schedule {
  const current = calculateProjection(rules, input)
  if (rules.taxYear === 2026 && input.years > 1 && input.income >= input.budget && Object.keys(input).every(key => legacyFields.has(key))) {
    const historical = calculateProjection(rules, { ...input, accountMode: 'theoretical', saleMode: 'longTerm' })
    const annual = historical.yearEnds.map(row => ({ ...row, traditional: row.traditional401k,
      assumption: 'v3.0.1 理论对照 · ' + historical.saleLabel }))
    return { ...current, annual, legacy: true }
  }
  return { ...current, annual: current.yearEnds, legacy: false }
}

function calculateProjection(rules: UsRules, input: AccountPlan) {
  const { budget, years, recurring, growth, yieldRate, state, retirementRate, status, income,
    accountMode = 'actual', saleMode = 'yearEnd' } = input
  const rates = accountRates(rules, input, budget)
  const { ordinary, stateRate, hsaRate } = rates
  const netFraction = positive(1 - ordinary - stateRate)
  const savings = input.funding === 'savings' && accountMode === 'actual'
  const eligibility = assessAccounts(rules, { ...input, accountMode }, budget * netFraction, budget * (1 - hsaRate))
  const available = (Object.keys(eligibility) as Account[]).filter(k => eligibility[k].status === 'available')
  const depositAmount = budget * (savings ? 1 : netFraction)
  const hsa = position()
  const hsaConforms = rules.states[state].hsaStateTaxConformity
  const stateBase = stateTax(rules, state, status, income, 0).total
  const extraState = (dividends: number, longGain = 0, shortGain = 0) =>
    stateTax(rules, state, status, income + dividends + longGain + shortGain, longGain).total - stateBase
  const wages = { status, income, shortGain: 0, longGain: 0, qualifiedDividends: 0, ordinaryDividends: 0 }
  const federalBase = federalTax(rules, wages).total
  function investmentCost(dividends: number, shortGain = 0, longGain = 0) {
    const federal = federalTax(rules, { ...wages, shortGain, longGain, qualifiedDividends: dividends })
    return federal.total - federalBase + extraState(dividends, longGain, shortGain)
  }
  const lots: TaxLot[] = []
  let price = 100, balance = 0, dividendTax = 0, gross = 0, contributions = 0
  function buy(acquired: string, basis: number, kind: TaxLot['kind']) {
    if (basis > 0) lots.push({ acquired, basis, kind, shares: basis / price })
  }
  const annual = Array.from({ length: years }, (_, index) => {
    const year = rules.taxYear + index
    const deposit = recurring || !index ? budget : 0
    contributions += deposit
    gross = (gross + deposit) * (1 + growth + yieldRate)
    const values: Partial<Record<Account, number>> = {}
    const taxes: Partial<Record<Account, number>> = {}
    function post(key: Account, value: number, tax: number) {
      if (available.includes(key)) {
        values[key] = value
        taxes[key] = tax
      }
    }
    const entryTax = contributions * (1 - netFraction)
    post('traditional401k', gross * (1 - retirementRate), gross * retirementRate)
    post('traditionalIra', gross * (1 - retirementRate), gross * retirementRate)
    post('roth', gross * netFraction, entryTax)

    function brokerage() {
      const added = deposit ? depositAmount : 0
      buy(year + '-01-01', added, 'deposit')
      const dividends = (balance + added) * yieldRate
      const annualTax = investmentCost(dividends)
      dividendTax += annualTax
      const reinvest = positive(dividends - annualTax)
      balance = (balance + added) * (1 + growth) + reinvest
      price *= 1 + growth
      const sold = year + '-12-31'
      if (price > 0) buy(sold, reinvest, 'dividend')
      const sale = sellTaxLots(lots, sold, price, undefined, saleMode)
      // A total loss retires the old security. Start a fresh security at par.
      if (!price) {
        lots.length = 0
        price = 100
        buy(sold, reinvest, 'dividend')
      }
      const { shortGain, longGain } = sale
      // Offset unlike terms once. No assumed credit for a residual loss.
      const st = positive(shortGain + Math.min(0, longGain))
      const lt = positive(longGain + Math.min(0, shortGain))
      const taxableExitTax = investmentCost(dividends, st, lt) - annualTax
      post('taxable', balance - taxableExitTax, (savings ? 0 : entryTax) + dividendTax + taxableExitTax)
      return { taxableExitTax, taxableDividendTax: dividendTax, deposited: added,
        shortGain, longGain, lots: sale.realized, sold, priceGain: st + lt }
    }
    function health() {
      const added = deposit * (1 - hsaRate)
      const dividends = (hsa.balance + added) * yieldRate
      const withheld = hsaConforms ? 0 : extraState(dividends)
      const gain = grow(hsa, added, growth, yieldRate, withheld)
      const exit = hsaConforms ? 0 : extraState(dividends, gain) - withheld
      const net = hsaConforms ? gross : hsa.balance - exit
      post('hsa', net, contributions * hsaRate + hsa.dividendTax + exit)
      return { hsaStateDrag: gross - net, hsaDividendTax: hsa.dividendTax }
    }
    const taxable = available.includes('taxable') ? brokerage() : undefined
    const healthSavings = available.includes('hsa') ? health() : undefined
    return { year: index + 1, gross, ...taxable, ...healthSavings, ...values, taxes }
  })
  const last = annual.at(-1)
  const ranking = last ? [...available].sort((a, b) => last[b]! - last[a]!) : []
  return { yearEnds: annual, rates, eligibility, ranking, accountMode, saleMode, saleLabel: saleLabels[saleMode] }
}
export interface NraPlan {
  principal: number
  years: number
  growth: number
  yieldRate: number
  usFee: number
  irelandFee: number
  w8ben: boolean
}

// Form 706-NA: apply the unified credit to the tax on the whole US estate,
// preserving the marginal bands above the exemption (no gifts or other credits).
export function estateExposure(rules: UsRules, assets: number) {
  const { nraEstateTaxExemption: exemption, nraEstateTaxBrackets: bands, nraEstateTaxTopRate } = rules.nraInvestment
  const excess = positive(assets - exemption)
  const tax = positive(progressive(bands, assets) - progressive(bands, exemption))
  return { excess, tax, upperBound: excess * nraEstateTaxTopRate }
}

export function compareNra(rules: UsRules, input: NraPlan) {
  const { principal, years, growth, yieldRate, usFee, irelandFee, w8ben } = input
  const policy = rules.nraInvestment
  const usRate = w8ben ? policy.cnUsTreatyDividendWht : policy.statutoryDividendWht
  const fundRate = policy.irelandUcitsInternalWht
  const irelandRate = fundRate + (1 - fundRate) * policy.irelandInvestorExitWht
  const us = position(), ie = position()
  const annual = Array.from({ length: years }, (_, index) => {
    const deposit = index ? 0 : principal
    const usWithheld = (deposit + us.balance) * yieldRate * usRate
    const ieWithheld = (deposit + ie.balance) * yieldRate * irelandRate
    const usGain = grow(us, deposit, growth - usFee, yieldRate, usWithheld)
    grow(ie, deposit, growth - irelandFee, yieldRate, ieWithheld)
    return {
      year: index + 1, us: us.balance - usGain * policy.nraCapitalGainsUsTax, ie: ie.balance,
      usWithheld, ieWithheld, cumulativeUs: us.dividendTax, cumulativeIe: ie.dividendTax,
    }
  })
  return {
    annual, usRate, irelandRate,
    currentEstate: estateExposure(rules, principal),
    futureEstate: estateExposure(rules, years ? us.balance : principal),
    irelandUsEstateTax: 0,
  }
}
