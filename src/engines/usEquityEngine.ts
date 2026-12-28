import type { UsRules } from '../data'
import { federalTax, stateTax, type FilingStatus, type State } from './usTaxEngine'

const positive = (value: number) => Math.max(0, value)
// Suppress subtraction noise without rounding quotes or differences to cents.
const normalize = (amount: number) => Number(amount.toFixed(8)) || 0

function ordinaryTax(rules: UsRules, status: FilingStatus, income: number) {
  return federalTax(rules, {
    status, income, shortGain: 0, longGain: 0, ordinaryDividends: 0, qualifiedDividends: 0,
  }).ordinaryTax
}

export interface RsuInput {
  status: FilingStatus
  state: State
  salary: number
  vestValue: number
  otherWithholding?: number // state, local and Additional Medicare already withheld on these RSUs
}

// The RSUs are the year's only supplemental wages. Compare with federal
// flat-rate withholding and any separate amounts the employee supplies.
export function calculateRsu(rules: UsRules, input: RsuInput) {
  const { status, state, salary, vestValue } = input
  const policy = rules.federal.equityComp
  const lower = Math.min(vestValue, policy.rsuSupplementalHighThreshold)
  const federalWithholding = lower * policy.rsuSupplementalRate
    + (vestValue - lower) * policy.rsuSupplementalHighRate
  const wages = salary + vestValue
  const federal = ordinaryTax(rules, status, wages) - ordinaryTax(rules, status, salary)
  const stateIncrement = stateTax(rules, state, status, wages, 0).total
    - stateTax(rules, state, status, salary, 0).total
  const medicareBase = Math.min(vestValue, positive(wages - policy.additionalMedicareThreshold[status]))
  const additionalMedicare = medicareBase * policy.additionalMedicareRate
  const totalTax = federal + stateIncrement + additionalMedicare
  const totalWithholding = federalWithholding + (input.otherWithholding ?? 0)
  return {
    federalWithholding, federalTax: federal, federalGap: normalize(federal - federalWithholding),
    additionalMedicare, stateTax: stateIncrement, totalTax, totalWithholding,
    withholdingGap: normalize(totalTax - totalWithholding), net: vestValue - totalTax,
  }
}

export interface IsoInput {
  status: FilingStatus
  income: number // ordinary income before the standard deduction
  shares: number
  strike: number
  fmv: number
}

// Bracket the crossover independently of the user's exercise size. A zero
// spread or a zero top rate in Studio can leave the safe range unbounded.
function lastSafeInteger(safe: (n: number) => boolean) {
  let low = 0, high = 1
  while (safe(high)) {
    if (high === Number.MAX_SAFE_INTEGER) return null
    low = high
    high = Math.min(high * 2, Number.MAX_SAFE_INTEGER)
  }
  while (high - low > 1) {
    const mid = low + Math.floor((high - low) / 2)
    if (safe(mid)) low = mid
    else high = mid
  }
  return low
}

export function calculateIso(rules: UsRules, input: IsoInput) {
  const { status, income, shares, strike, fmv } = input
  const { amt } = rules.federal
  const regularTax = ordinaryTax(rules, status, income)
  // Normalize decimal quotes before multiplying a small spread by many shares.
  const spreadPerShare = positive(normalize(fmv - strike))
  function assess(spread: number) {
    // Form 6251 adds back the standard deduction. Shares are held past year-end.
    const amti = income + spread
    const reduction = positive(amti - amt.phaseoutThreshold[status]) * amt.phaseoutRate
    const exemption = positive(amt.exemption[status] - reduction)
    const amtTaxable = positive(amti - exemption)
    const tmt = Math.min(amtTaxable, amt.rate28Threshold) * amt.rate26
      + positive(amtTaxable - amt.rate28Threshold) * amt.rate28
    // Absorb floating-point noise only at equality. Rounding the tax to
    // dollars or cents here would allow exercises beyond the true crossover.
    const difference = tmt - regularTax
    const extraAmt = difference > 4 * Number.EPSILON * amti ? difference : 0
    return { spread, amti, exemption, amtTaxable, tmt, extraAmt }
  }

  const baselineAmt = assess(0).extraAmt
  const maxSafeCents = baselineAmt ? 0 : lastSafeInteger(cents => assess(cents / 100).extraAmt === 0)
  const maxSafeSpread = maxSafeCents === null ? null : maxSafeCents / 100
  const maxSafeShares = baselineAmt ? 0 : lastSafeInteger(n => assess(n * spreadPerShare).extraAmt === 0)

  const end = Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(Math.max(1, shares, maxSafeShares ?? 0) * 1.5))
  const counts = new Set(Array.from({ length: 33 }, (_, i) => Math.round(end * i / 32)))
  counts.add(shares)
  if (maxSafeShares !== null) {
    counts.add(maxSafeShares)
    counts.add(maxSafeShares + 1)
  }
  const curve = [...counts].sort((a, b) => a - b).map(count => {
    const { tmt, extraAmt } = assess(count * spreadPerShare)
    return { shares: count, regularTax, tmt, extraAmt }
  })
  return {
    spreadPerShare, regularTax, ...assess(shares * spreadPerShare),
    baselineAmt, maxSafeShares, maxSafeSpread, curve,
  }
}

export interface EsppInput {
  grantPrice: number
  purchasePrice: number // purchase-day market price before the plan discount
  salePrice: number // future price on the qualifying sale date
  shares: number
  discountRate?: number
  lookback: boolean
  ordinaryRate: number
  ltcgRate: number
}

export function compareEspp(rules: UsRules, input: EsppInput) {
  const { grantPrice, purchasePrice, salePrice, shares, lookback, ordinaryRate, ltcgRate } = input
  const cap = rules.federal.equityComp.esppMaxDiscountRate
  const discountRate = Math.min(cap, positive(input.discountRate ?? cap))
  const pricePaid = (lookback ? Math.min(grantPrice, purchasePrice) : purchasePrice) * (1 - discountRate)
  function disposition(gain: number, ordinaryIncome: number) {
    const capitalGain = gain - ordinaryIncome
    const ordinaryTax = ordinaryIncome * ordinaryRate
    // Report a capital loss without assuming a usable offset against other gains.
    const capitalTax = positive(capitalGain) * ltcgRate
    const totalTax = ordinaryTax + capitalTax
    return { ordinaryIncome, capitalGain, ordinaryTax, capitalTax, totalTax, netGain: gain - totalTax }
  }
  // Immediate sale at purchase-day FMV leaves no short-term capital gain.
  const purchaseGain = normalize((purchasePrice - pricePaid) * shares)
  const immediate = disposition(purchaseGain, purchaseGain)
  // IRC §423(c) uses the discount as if exercised on the grant date.
  const heldGain = normalize((salePrice - pricePaid) * shares)
  const grantDiscount = normalize(grantPrice * discountRate * shares)
  const qualifying = disposition(heldGain, Math.min(positive(heldGain), grantDiscount))
  return {
    pricePaid, discountRate, immediate, qualifying,
    taxDifference: normalize(immediate.totalTax - qualifying.totalTax),
    netDifference: normalize(qualifying.netGain - immediate.netGain),
  }
}
