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

export function federalTax(rules: UsRules, input: Investment) {
  const { status, income, shortGain, longGain, ordinaryDividends, qualifiedDividends } = input
  const { standardDeduction, ordinaryBrackets, ltcgBrackets, niit } = rules.federal
  const ordinary = income + shortGain + ordinaryDividends
  const preferential = longGain + qualifiedDividends
  const agi = ordinary + preferential
  const magi = agi + (input.magiAdjustment ?? 0)
  const netInvestment = shortGain + ordinaryDividends + preferential
  const deduction = standardDeduction[status]
  const ordinaryTaxable = positive(ordinary - deduction)
  // Unused standard deduction shelters preferential income before stacking.
  const taxable = positive(agi - deduction)
  const ordinaryTax = progressive(ordinaryBrackets[status], ordinaryTaxable)
  const bands = ltcgBrackets[status]
  const stack = layers(bands, taxable, ordinaryTaxable)
  const ltcgTax = stack.reduce((sum, band) => sum + band.tax, 0)
  const zeroLimit = bands.find(b => b.rate !== 0)?.min ?? Infinity
  const zeroHeadroom = positive(zeroLimit - taxable)
  const harvestingRoom = zeroHeadroom + positive(deduction - agi)
  const niitBase = Math.min(netInvestment, positive(magi - niit.thresholds[status]))
  const niitTax = niitBase * niit.rate
  return {
    agi, magi, netInvestment, ordinaryTaxable, ordinaryTax, stack, ltcgTax,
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
  return { state, taxable, base, surcharge, local, recapture, total: base + surcharge + local }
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

export interface AccountPlan {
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

export function projectAccounts(rules: UsRules, input: AccountPlan) {
  const { budget, years, recurring, growth, yieldRate, state, retirementRate, status, income } = input
  const rates = accountRates(rules, input, budget)
  const { ordinary, stateRate, hsaRate } = rates
  const taxable = position(), hsa = position()
  const hsaConforms = rules.states[state].hsaStateTaxConformity
  const stateBase = stateTax(rules, state, status, income, 0).total
  const extraState = (dividends: number, gain = 0) =>
    stateTax(rules, state, status, income + dividends + gain, gain).total - stateBase
  function investmentCost(dividends: number, gain = 0) {
    const federal = federalTax(rules, {
      status, income, shortGain: 0, longGain: gain,
      qualifiedDividends: dividends, ordinaryDividends: 0,
    })
    return federal.ltcgTax + federal.niitTax + extraState(dividends, gain)
  }
  let gross = 0, contributions = 0
  const netFraction = positive(1 - ordinary - stateRate)
  const annual = Array.from({ length: years }, (_, index) => {
    const deposit = recurring || !index ? budget : 0
    contributions += deposit
    gross = (gross + deposit) * (1 + growth + yieldRate)
    const dividends = (taxable.balance + deposit * netFraction) * yieldRate
    const annualTax = investmentCost(dividends)
    const gain = grow(taxable, deposit * netFraction, growth, yieldRate, annualTax)
    // Liquidation is stacked on top of this year's dividends, not a fresh zero band.
    const taxableExitTax = investmentCost(dividends, gain) - annualTax
    const hsaDeposit = deposit * (1 - hsaRate)
    const hsaDividend = (hsa.balance + hsaDeposit) * yieldRate
    const hsaWithheld = hsaConforms ? 0 : extraState(hsaDividend)
    const hsaGain = grow(hsa, hsaDeposit, growth, yieldRate, hsaWithheld)
    const hsaExit = hsaConforms ? 0 : extraState(hsaDividend, hsaGain) - hsaWithheld
    const hsaNet = hsaConforms ? gross : hsa.balance - hsaExit
    const depositTax = contributions * (1 - netFraction)
    return {
      year: index + 1, gross,
      taxable: taxable.balance - taxableExitTax, taxableExitTax,
      taxableDividendTax: taxable.dividendTax,
      traditional: gross * (1 - retirementRate),
      roth: gross * netFraction,
      hsa: hsaNet, hsaStateDrag: gross - hsaNet, hsaDividendTax: hsa.dividendTax,
      taxes: {
        taxable: depositTax + taxable.dividendTax + taxableExitTax,
        roth: depositTax,
        traditional: gross * retirementRate,
        hsa: contributions * hsaRate + hsa.dividendTax + hsaExit,
      },
    }
  })
  return { annual, rates }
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
