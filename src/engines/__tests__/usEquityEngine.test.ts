import { describe, expect, it } from 'vitest'
import us from '../../../data/rules/us-2026.json'
import { activeRules } from '../../studioModel'
import {
  calculateIso, calculateRsu, compareEspp, type EsppInput, type IsoInput, type RsuInput,
} from '../usEquityEngine'

const rsu: RsuInput = { status: 'single', state: 'CA', salary: 180_000, vestValue: 100_000 }

describe('Supplemental wages and RSU withholding', () => {
  it('stacks the vesting across three federal brackets and adds only incremental taxes', () => {
    const x = calculateRsu(us, rsu)
    expect(x.federalWithholding).toBe(22_000)
    expect(x.federalTax).toBeCloseTo(37_875 * 0.24 + 54_450 * 0.32 + 7_675 * 0.35)
    expect(x.federalGap).toBeCloseTo(7_200.25)
    expect(x.additionalMedicare).toBeCloseTo(720)
    expect(x.stateTax).toBeCloseTo(9_300)
    expect(x.totalTax).toBeCloseTo(39_220.25)
    expect(x.withholdingGap).toBeCloseTo(17_220.25)
    expect(x.net).toBeCloseTo(60_779.75)
  })

  it.each([
    [0, 0], [999_999, 219_999.78], [1_000_000, 220_000], [1_000_001, 220_000.37], [1_200_000, 294_000],
  ])('uses the supplemental threshold independently of salary for a $%i vest', (vestValue, expected) => {
    const x = calculateRsu(us, { ...rsu, salary: 1_200_000, vestValue })
    expect(x.federalWithholding).toBeCloseTo(expected)
    expect(x.federalTax).toBeCloseTo(vestValue * 0.37)
    expect(x.stateTax).toBeCloseTo(vestValue * 0.133)
    expect(x.additionalMedicare).toBeCloseTo(vestValue * 0.009)
  })

  it.each([
    ['FL', 0], ['TX', 0], ['WA', 0], ['CA', 9_300], ['NY', 8_484], ['NYC', 12_360],
  ] as const)('includes recapture and local tax where applicable in %s', (state, expected) => {
    const x = calculateRsu(us, { ...rsu, state })
    expect(x.stateTax).toBeCloseTo(expected)
    expect(x.withholdingGap).toBeCloseTo(7_920.25 + expected)
  })

  it('preserves overwithholding and consumes the standard deduction once', () => {
    const x = calculateRsu(us, { ...rsu, state: 'TX', salary: 12_000, vestValue: 10_000 })
    expect(x.federalTax).toBeCloseTo(590)
    expect(x.additionalMedicare).toBe(0)
    expect(x.withholdingGap).toBeCloseTo(-1_610)
  })

  it('credits separate payroll withholding once without changing tax liability or net value', () => {
    const before = calculateRsu(us, rsu)
    const after = calculateRsu(us, { ...rsu, otherWithholding: 10_020 })
    expect(after.totalWithholding).toBe(32_020)
    expect(after.withholdingGap).toBeCloseTo(after.federalGap)
    expect(after.totalTax).toBe(before.totalTax)
    expect(after.net).toBe(before.net)
  })

  it('reports exactly zero when the entire vest falls in the withholding bracket', () => {
    const x = calculateRsu(us, { ...rsu, state: 'FL', salary: 80_000, vestValue: 1 })
    expect(x.federalGap).toBe(0)
    expect(x.withholdingGap).toBe(0)
  })

  it.each([['single', 200_000], ['hoh', 200_000], ['mfj', 250_000]] as const)(
    'applies the additional Medicare threshold to gross %s wages', (status, threshold) => {
      const p = { ...rsu, status, salary: threshold - 10_000, vestValue: 10_000 }
      expect(calculateRsu(us, p).additionalMedicare).toBe(0)
      expect(calculateRsu(us, { ...p, vestValue: 11_000 }).additionalMedicare).toBeCloseTo(9)
    },
  )

  it('uses the 2026 HoH boundary at $201,750 after the standard deduction', () => {
    const x = calculateRsu(us, { ...rsu, status: 'hoh', salary: 201_749 + 24_150, vestValue: 2 })
    expect(x.federalTax).toBeCloseTo(0.24 + 0.32)
  })

  it('honors Studio changes to withholding, Medicare and state rates together', () => {
    const draft = activeRules('us', {
      'federal.equityComp.rsuSupplementalRate': 0.20,
      'federal.equityComp.rsuSupplementalHighThreshold': 75_000,
      'federal.equityComp.rsuSupplementalHighRate': 0.40,
      'federal.equityComp.additionalMedicareRate': 0.01,
      'federal.equityComp.additionalMedicareThreshold.single': 210_000,
      'states.CA.brackets.single.5.rate': 0.10,
    })
    const x = calculateRsu(draft, rsu)
    expect(x.federalWithholding).toBe(25_000)
    expect(x.additionalMedicare).toBe(700)
    expect(x.withholdingGap).toBeCloseTo(14_900.25)
    expect(calculateRsu(us, rsu).federalWithholding).toBe(22_000)
  })
})

const iso: IsoInput = { status: 'single', income: 180_000, shares: 5_000, strike: 5, fmv: 25 }

describe('ISO exercise held through year-end and the 2026 AMT crossover', () => {
  it('adds back the standard deduction and isolates the excess over regular tax', () => {
    const x = calculateIso(us, iso)
    expect(x.regularTax).toBeCloseTo(31_934)
    expect(x).toMatchObject({
      spreadPerShare: 20, spread: 100_000, amti: 280_000, exemption: 90_100,
      amtTaxable: 189_900, baselineAmt: 0, maxSafeSpread: 32_923.07, maxSafeShares: 1_646,
    })
    expect(x.tmt).toBeCloseTo(49_374)
    expect(x.extraAmt).toBeCloseTo(17_440)
  })

  it.each([
    ['single', 500_000, 90_100], ['single', 500_001, 90_099.5], ['single', 680_200, 0],
    ['hoh', 600_000, 40_100], ['hoh', 700_000, 0],
    ['mfj', 1_000_000, 140_200], ['mfj', 1_100_000, 90_200], ['mfj', 1_280_400, 0],
  ] as const)('reduces the %s exemption by 50%% of excess AMTI at $%i', (status, amti, exemption) => {
    const x = calculateIso(us, { ...iso, status, shares: 1, strike: 0, fmv: amti - iso.income })
    expect(x.exemption).toBe(exemption)
    expect(x.tmt).toBeCloseTo(63_570 + (amti - exemption - 244_500) * 0.28)
  })

  it('uses the 26% / 28% split after subtracting the exemption', () => {
    const tax = (n: number) => calculateIso(us, { ...iso, income: 0, strike: 0, fmv: 1, shares: n }).tmt
    expect(tax(334_599)).toBeCloseTo(63_569.74)
    expect(tax(334_600)).toBeCloseTo(63_570)
    expect(tax(334_601)).toBeCloseTo(63_570.28)
  })

  it.each([
    ['single', 0], ['single', 180_000], ['single', 495_000], ['single', 630_000],
    ['mfj', 1_000_000], ['hoh', 700_000], ['hoh', 2_000_000],
  ] as const)('finds the final safe share and cent for %s at $%i regardless of the selection', (status, income) => {
    const p = { ...iso, status, income, shares: 1, strike: 19.98, fmv: 35.19 }
    const x = calculateIso(us, p)
    const safe = x.maxSafeShares!
    const cents = Math.round(x.maxSafeSpread! * 100)
    expect(safe).toBeGreaterThan(0)
    expect(calculateIso(us, { ...p, shares: safe }).extraAmt).toBe(0)
    expect(calculateIso(us, { ...p, shares: safe + 1 }).extraAmt).toBeGreaterThan(0)
    const penny = { ...p, strike: 100.01, fmv: 100.02 }
    expect(calculateIso(us, { ...penny, shares: cents }).extraAmt).toBe(0)
    expect(calculateIso(us, { ...penny, shares: cents + 1 }).extraAmt).toBeGreaterThan(0)
    expect(calculateIso(us, penny).maxSafeShares).toBe(cents)
  })

  it('includes both sides of the exact crossover and the selected share count on the curve', () => {
    const { curve, maxSafeShares, extraAmt } = calculateIso(us, iso)
    const counts = curve.map(point => point.shares)
    expect(counts[0]).toBe(0)
    expect(counts.at(-1)).toBeGreaterThan(iso.shares)
    expect(counts).toEqual([...new Set(counts)].sort((a, b) => a - b))
    expect(curve.find(p => p.shares === iso.shares)?.extraAmt).toBe(extraAmt)
    expect(curve.find(p => p.shares === maxSafeShares)?.extraAmt).toBe(0)
    expect(curve.find(p => p.shares === maxSafeShares! + 1)?.extraAmt).toBeGreaterThan(0)
  })

  it.each([4, 5])('reports no share limit with FMV $%i at or below strike', fmv => {
    const x = calculateIso(us, { ...iso, fmv })
    expect(x).toMatchObject({ spreadPerShare: 0, spread: 0, maxSafeShares: null, maxSafeSpread: 32_923.07 })
    expect(x.curve.every(p => p.extraAmt === 0)).toBe(true)
  })

  it('uses the same active AMT parameters for the curve and both searches', () => {
    const draft = activeRules('us', {
      'federal.amt.phaseoutThreshold.single': 200_000, 'federal.amt.phaseoutRate': 0.25,
      'federal.amt.rate28Threshold': 100_000, 'federal.amt.rate26': 0.25, 'federal.amt.rate28': 0.30,
    })
    const x = calculateIso(draft, iso)
    expect(x.exemption).toBe(70_100)
    expect(x.tmt).toBeCloseTo(25_000 + 109_900 * 0.3)
    expect(x.maxSafeSpread).toBe(30_570.66)
    expect(x.maxSafeShares).toBe(1_528)
    expect(x.curve.find(p => p.shares === 1_529)?.extraAmt).toBeGreaterThan(0)
  })

  it('handles pre-existing AMT or no possible AMT under draft rules', () => {
    const noExemption = activeRules('us', { 'federal.amt.exemption.single': 0 })
    const x = calculateIso(noExemption, { ...iso, shares: 0 })
    expect(x.baselineAmt).toBeCloseTo(180_000 * 0.26 - 31_934)
    expect(x).toMatchObject({ maxSafeShares: 0, maxSafeSpread: 0, extraAmt: x.baselineAmt })
    const zeroRates = activeRules('us', { 'federal.amt.rate26': 0, 'federal.amt.rate28': 0 })
    expect(calculateIso(zeroRates, iso)).toMatchObject({ maxSafeShares: null, maxSafeSpread: null, extraAmt: 0 })
  })
})

const espp: EsppInput = {
  grantPrice: 100, purchasePrice: 120, salePrice: 140, shares: 100, lookback: true,
  ordinaryRate: 0.35, ltcgRate: 0.2,
}

describe('Section 423 ESPP dispositions', () => {
  it('uses purchase-day FMV for immediate sale and only the grant discount as qualifying wages', () => {
    const x = compareEspp(us, espp)
    expect(x.pricePaid).toBe(85)
    expect(x.immediate).toEqual({
      ordinaryIncome: 3_500, capitalGain: 0, ordinaryTax: 1_225, capitalTax: 0, totalTax: 1_225, netGain: 2_275,
    })
    expect(x.qualifying).toEqual({
      ordinaryIncome: 1_500, capitalGain: 4_000, ordinaryTax: 525, capitalTax: 800, totalTax: 1_325, netGain: 4_175,
    })
    expect(x.taxDifference).toBe(-100)
    expect(x.netDifference).toBe(1_900)
  })

  it('separates tax savings from price changes by comparing at the same sale price', () => {
    const x = compareEspp(us, { ...espp, salePrice: espp.purchasePrice })
    expect(x.taxDifference).toBe(300)
    expect(x.netDifference).toBe(x.taxDifference)
  })

  it('shows equal outcomes for unchanged decimal quotes', () => {
    const x = compareEspp(us, { ...espp, grantPrice: 100.6, purchasePrice: 100.6, salePrice: 100.6 })
    expect(x.immediate).toEqual(x.qualifying)
    expect(x.netDifference).toBe(0)
    expect(x.taxDifference).toBe(0)
  })

  it('turns off lookback and still evaluates the hypothetical grant-date discount', () => {
    const x = compareEspp(us, { ...espp, lookback: false })
    expect(x.pricePaid).toBe(102)
    expect(x.immediate.ordinaryIncome).toBe(1_800)
    expect(x.qualifying).toMatchObject({ ordinaryIncome: 1_500, capitalGain: 2_300 })
    expect(compareEspp(us, { ...espp, grantPrice: 150 }).pricePaid).toBe(102)
  })

  it.each([
    [90, 500, 0, 175], [85, 0, 0, 0], [70, 0, -1_500, 0],
  ])('caps ordinary income at the gain and preserves a loss at $%i', (salePrice, ordinaryIncome, capitalGain, totalTax) => {
    const x = compareEspp(us, { ...espp, salePrice })
    expect(x.qualifying).toMatchObject({ ordinaryIncome, capitalGain, totalTax })
    expect(x.immediate.ordinaryIncome).toBe(3_500)
  })

  it('honors explicit discounts and applies the Studio cap as the default and maximum', () => {
    const draft = activeRules('us', { 'federal.equityComp.esppMaxDiscountRate': 0.1 })
    expect(compareEspp(draft, espp).pricePaid).toBe(90)
    expect(compareEspp(draft, { ...espp, discountRate: 0.15 }).pricePaid).toBe(90)
    expect(compareEspp(draft, { ...espp, discountRate: 0.05 }).pricePaid).toBe(95)
    expect(compareEspp(draft, { ...espp, discountRate: 0 }).qualifying.ordinaryIncome).toBe(0)
    expect(compareEspp(us, espp).discountRate).toBe(0.15)
  })
})
