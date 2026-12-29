import { describe, expect, it } from 'vitest'
import us from '../../../data/rules/us-2026.json'
import { activeRules } from '../../studioModel'
import {
  compareNra, estateExposure, federalTax, harvestLosses, investmentTax, projectAccounts, stateTax,
  type AccountPlan, type Harvest, type Investment, type NraPlan,
} from '../usTaxEngine'

const income: Investment = {
  status: 'single', income: 0, shortGain: 0, longGain: 0,
  ordinaryDividends: 0, qualifiedDividends: 0,
}

describe('Federal ordinary income, qualified dividends and stacked long gains', () => {
  it('fills only the unused piece of the zero band with qualified income', () => {
    const x = federalTax(us, { ...income, income: 50_000, shortGain: 5_000,
      ordinaryDividends: 1_100, longGain: 12_000, qualifiedDividends: 8_000 })
    expect(x.ordinaryTaxable).toBe(40_000)
    expect(x.ordinaryTax).toBeCloseTo(4_552)
    expect(x.stack.map(b => b.amount)).toEqual([9_450, 10_550, 0])
    expect(x.ltcgTax).toBeCloseTo(1_582.5)
    expect(x.zeroHeadroom).toBe(0)
    expect(x.total).toBeCloseTo(6_134.5)
  })

  it('consumes the standard deduction once, even with no salary', () => {
    const x = federalTax(us, { ...income, longGain: 100_000 })
    expect(x.stack.map(b => b.amount)).toEqual([49_450, 34_450, 0])
    expect(x.ltcgTax).toBeCloseTo(5_167.5)
    const y = federalTax(us, { ...income, qualifiedDividends: 1_000 })
    expect(y.zeroHeadroom).toBe(49_450)
    expect(y.harvestingRoom).toBe(64_550)
  })

  it.each([
    ['single', 16_100, 49_450, 545_500],
    ['mfj', 32_200, 98_900, 613_700],
    ['hoh', 24_150, 66_200, 579_600],
  ] as const)('splits %s gains precisely at both boundaries', (status, deduction, zero, middle) => {
    const baseline = { ...income, status, income: deduction + 500, qualifiedDividends: 500 }
    expect(federalTax(us, baseline).zeroHeadroom).toBe(zero - 1_000)
    const x = federalTax(us, { ...baseline, longGain: middle })
    expect(x.stack.map(b => b.amount)).toEqual([zero - 500, middle - zero, 1_000])
    expect(x.ltcgTax).toBeCloseTo((middle - zero) * 0.15 + 200)
  })

  it('uses all seven ordinary brackets and taxes only gain above the top cutoff', () => {
    const x = federalTax(us, { ...income, income: 656_800, longGain: 500 })
    expect(x.ordinaryTax).toBeCloseTo(193_016.25)
    expect(x.ltcgTax).toBe(100)
    expect(federalTax(us, { ...income, status: 'mfj', income: 800_900 }).ordinaryTax).toBeCloseTo(206_583.5)
  })

  it('applies every 2026 federal HoH breakpoint from IRS Table 2 after the standard deduction', () => {
    const tax = (taxable: number) => federalTax(us, { ...income, status: 'hoh', income: taxable + 24_150 }).ordinaryTax
    for (const [floor, accumulated, rate] of [
      [0, 0, 0.10], [17_700, 1_770, 0.12], [67_450, 7_740, 0.22], [105_700, 16_155, 0.24],
      [201_750, 39_207, 0.32], [256_200, 56_631, 0.35], [640_600, 191_171, 0.37],
    ]) {
      expect(tax(floor)).toBeCloseTo(accumulated, 6)
      expect(tax(floor + 1)).toBeCloseTo(accumulated + rate, 6)
    }
  })

  it('caps NIIT at net investment income or MAGI excess and respects filing status', () => {
    const x = { ...income, income: 198_000, longGain: 10_000 }
    expect(federalTax(us, x).niitTax).toBeCloseTo(304)
    expect(federalTax(us, { ...x, status: 'hoh', magiAdjustment: 2_500 }).niitTax).toBeCloseTo(380)
    expect(federalTax(us, { ...x, status: 'mfj', magiAdjustment: 42_000 }).niitTax).toBe(0)
    expect(federalTax(us, { ...x, status: 'mfj', income: 250_000 }).niitTax).toBeCloseTo(380)
    expect(federalTax(us, { ...income, income: 400_000 }).niitTax).toBe(0)
  })

  it('reads all thresholds and rates from the supplied draft without mutating the baseline', () => {
    const draft = structuredClone(us)
    draft.federal.standardDeduction.single = 10_000
    const [a, b] = draft.federal.ltcgBrackets.single
    a.max = b.min = 20_000
    b.rate = 0.17
    draft.federal.niit.thresholds.single = 39_000
    const x = federalTax(draft, { ...income, income: 15_000, longGain: 25_000 })
    expect(x.stack.map(band => band.amount)).toEqual([15_000, 10_000, 0])
    expect(x.ltcgTax).toBeCloseTo(1_700)
    expect(x.niitTax).toBeCloseTo(38)
    expect(us.federal.ltcgBrackets.single[0].max).toBe(49_450)
  })
})

describe('State comparisons', () => {
  it('compares seven states plus NYC, with no individual income tax in Florida, Nevada or Texas', () => {
    const x = investmentTax(us, { ...income, income: 100_000, longGain: 2_000_000 })
    expect(x.comparisons.map(s => s.state).sort()).toEqual(['CA', 'DE', 'FL', 'NV', 'NY', 'NYC', 'TX', 'WA'])
    expect(x.comparisons.filter(s => s.total === 0).map(s => s.state).sort()).toEqual(['FL', 'NV', 'TX'])
    x.comparisons.forEach(s => expect(s.net + s.total + x.federal.total).toBeCloseTo(2_100_000))
  })

  it.each([
    ['single', 3_250], ['mfj', 6_500], ['hoh', 3_250],
  ] as const)('applies the DE %s deduction and each 2026 marginal rate to long gains', (status, deduction) => {
    const de = (agi: number) => stateTax(us, 'DE', status, agi, agi, 4_000)
    expect(de(deduction - 1).taxable).toBe(0)
    for (const [floor, accumulated, rate] of [
      [0, 0, 0], [2_000, 0, 0.022], [5_000, 66, 0.039], [10_000, 261, 0.048],
      [20_000, 741, 0.052], [25_000, 1_001, 0.0555], [60_000, 2_943.50, 0.066],
    ]) {
      const atFloor = de(deduction + floor)
      expect(atFloor.taxable).toBe(floor)
      expect(atFloor.total).toBeCloseTo(accumulated, 6)
      expect(de(deduction + floor + 1).total).toBeCloseTo(accumulated + rate, 6)
    }
  })

  it('uses each of the nine CA bands on all income including LTCG', () => {
    const ca = (taxable: number) => stateTax(us, 'CA', 'single', taxable + 5_900, 0)
    for (const band of us.states.CA.brackets.single) {
      expect(ca(band.min + 100).base - ca(band.min).base).toBeCloseTo(100 * band.rate, 6)
    }
    expect(ca(768_213).base).toBeCloseTo(74_675.27)
    expect(ca(1_000_000).surcharge).toBe(0)
    const million = stateTax(us, 'CA', 'mfj', 1_111_800, 1_111_800)
    expect(million.surcharge).toBe(1_000)
    expect(ca(500_000)).toEqual(stateTax(us, 'CA', 'single', 505_900, 505_900))
  })

  it('applies 2026 California Schedule Z HoH rates at every floor before the surcharge', () => {
    const tax = (taxable: number) => stateTax(us, 'CA', 'hoh', taxable + 11_800, 0).base
    for (const [floor, accumulated, rate] of [
      [0, 0, 0.01], [22_927, 229.27, 0.02], [54_316, 857.05, 0.04], [70_018, 1_485.13, 0.06],
      [86_654, 2_483.29, 0.08], [102_356, 3_739.45, 0.093], [522_385, 42_802.147, 0.103],
      [626_864, 53_563.484, 0.113], [1_044_771, 100_786.975, 0.123],
    ]) {
      expect(tax(floor)).toBeCloseTo(accumulated, 6)
      expect(tax(floor + 1)).toBeCloseTo(accumulated + rate, 6)
    }
  })

  it('adds back HSA only where the selected rules require it', () => {
    expect(stateTax(us, 'CA', 'single', 5_900, 0, 4_000).total).toBe(40)
    expect(stateTax(us, 'NY', 'single', 8_000, 0, 4_000).total).toBe(0)
  })

  it('adds the state recapture once in NY and NYC and keeps city tax separate', () => {
    expect(stateTax(us, 'NY', 'single', 16_500, 0).total).toBeCloseTo(331.5)
    expect(stateTax(us, 'NY', 'mfj', 16_050, 0).total).toBe(0)
    const ny = stateTax(us, 'NY', 'single', 108_000, 90_000)
    const nyc = stateTax(us, 'NYC', 'single', 108_000, 90_000)
    expect(ny.base).toBeCloseTo(331.5 + 140.8 + 113.3 + 3_604.5 + 1_141.65)
    expect(nyc.base).toBeCloseTo(ny.base)
    expect(nyc.recapture).toBeCloseTo(ny.recapture)
    expect(ny.recapture).toBeCloseTo(568.25 * 0.007)
    expect(nyc.local).toBeCloseTo(369.36 + 489.06 + 954.75 + 1_938)
    expect(nyc.total).toBeCloseTo(ny.base + ny.recapture + nyc.local)
    const { federal, comparisons } = investmentTax(us, { ...income, income: 18_000, longGain: 90_000 })
    for (const row of comparisons) {
      if (row.state === 'NY' || row.state === 'NYC') {
        expect(row.totalTax).toBeCloseTo(federal.total + ny.base + ny.recapture + row.local)
        expect(row.net).toBeCloseTo(108_000 - row.totalTax)
      } else expect(row.recapture).toBe(0)
    }
  })

  it.each([
    [100_000, 0], [107_650, 0], [107_653, 0.0001], [132_650, 0.5], [157_650, 1], [200_000, 1],
  ])('phases in the initial NY benefit to four decimal places at AGI $%i', (agi, fraction) => {
    const ny = stateTax(us, 'NY', 'single', agi, 0)
    expect(ny.recapture).toBeCloseTo(568.25 * fraction, 6)
    expect(ny.total).toBeCloseTo(ny.base + ny.recapture, 6)
  })

  it('uses the filing-specific initial worksheet rate and the current taxable income', () => {
    const joint = stateTax(us, 'NY', 'mfj', 132_650, 0)
    expect(joint.recapture).toBeCloseTo((joint.taxable * 0.054 - joint.base) / 2)
    const hoh = stateTax(us, 'NY', 'hoh', 112_650, 0)
    expect(hoh.recapture).toBeCloseTo((hoh.taxable * 0.059 - hoh.base) / 10)
  })

  it('carries forward prior benefits and phases in just the next increment in higher brackets', () => {
    const ny = (agi: number) => stateTax(us, 'NY', 'single', agi, 0)
    expect(ny(215_400 + 8_000).recapture).toBeCloseTo(568.25)
    expect(ny(215_400 + 25_000).recapture).toBeCloseTo(568.25 + 215_400 * 0.0095 / 2)
    expect(ny(1_077_550 + 25_000).recapture).toBeCloseTo(2_614.55 + 1_077_550 * 0.028 / 2)
    const high = ny(1_500_000)
    expect(high.recapture).toBeCloseTo(32_785.95)
    expect(high.total).toBeCloseTo(1_492_000 * 0.0965)
    expect(ny(25_000_001).total).toBeCloseTo(24_992_001 * 0.109)
  })

  it('uses the active NY AGI threshold, phase-in interval and marginal rates', () => {
    const draft = activeRules('us', {
      'states.NY.highIncomeRecaptureAgi': 120_000, 'states.NY.recapturePhaseInBand': 40_000,
      'states.NY.brackets.single.4.rate': 0.06,
    })
    expect(stateTax(draft, 'NY', 'single', 120_000, 0).recapture).toBe(0)
    const ny = stateTax(draft, 'NYC', 'single', 130_000, 0)
    expect(ny.recapture).toBeCloseTo((ny.taxable * 0.06 - ny.base) / 4)
  })

  it('excludes wages and dividends in WA, applies the surtax after deduction', () => {
    const wa = (gain: number) => stateTax(us, 'WA', 'mfj', 5_000_000, gain).total
    expect(wa(290_000)).toBe(0)
    expect(wa(290_001)).toBeCloseTo(0.07)
    expect(wa(1_290_000)).toBeCloseTo(70_000)
    expect(wa(1_390_000)).toBeCloseTo(79_900)
    const draft = structuredClone(us)
    draft.states.WA.ltcgStandardDeduction = 300_000
    expect(stateTax(draft, 'WA', 'single', 300_000, 300_000).total).toBe(0)
  })
})

const losses: Harvest = {
  shortGain: 12_000, shortLoss: 4_000, longGain: 4_000, longLoss: 9_000,
  ordinaryRate: 0.32, ltcgRate: 0.15, mfs: false,
}

describe('Schedule D', () => {
  it('nets inside each term first, then offsets the positive term at its own rate', () => {
    expect(harvestLosses(us, losses)).toMatchObject({
      shortNet: 8_000, longNet: -5_000, shortAfter: 3_000, longAfter: 0,
      crossed: 5_000, before: 4_440, after: 960, saved: 3_480, carryforward: 0,
    })
    expect(harvestLosses(us, { ...losses, shortLoss: 14_000, longLoss: 0 })).toMatchObject({
      crossed: 2_000, after: 300, longAfter: 2_000, shortAfter: 0,
    })
  })

  it('applies the ordinary cap after cross-netting, with separate MFS limit', () => {
    const x = { ...losses, longLoss: 20_000 }
    expect(harvestLosses(us, x)).toMatchObject({
      crossed: 8_000, ordinaryOffset: 3_000, saved: 5_400, carryforward: 5_000, longCarry: 5_000,
    })
    expect(harvestLosses(us, { ...x, mfs: true })).toMatchObject({
      ordinaryOffset: 1_500, saved: 4_920, carryforward: 6_500,
    })
  })

  it('preserves loss character, consumes short losses first and handles low ordinary income', () => {
    const x = { ...losses, shortLoss: 14_000 }
    expect(harvestLosses(us, x)).toMatchObject({ shortCarry: 0, longCarry: 4_000 })
    expect(harvestLosses(us, { ...x, availableOrdinary: 500 })).toMatchObject({
      shortCarry: 1_500, longCarry: 5_000, carryforward: 6_500,
    })
    const draft = structuredClone(us)
    draft.federal.lossHarvesting.ordinaryIncomeOffsetCap = 6_000
    expect(harvestLosses(draft, x).carryforward).toBe(1_000)
  })
})

const plan: AccountPlan = {
  income: 100_000, budget: 4_000, years: 20, recurring: true, yieldRate: 0.02,
  growth: 0.05, state: 'FL', status: 'single', retirementRate: 0.2,
}

describe('Account projections', () => {
  it('uses equal pretax budgets, basis-adjusted dividends and hypothetical exit tax', () => {
    const { annual } = projectAccounts(us, plan)
    expect(annual).toHaveLength(20)
    const [one] = annual
    expect(one.taxableDividendTax).toBeCloseTo(9.36)
    expect(one.taxableExitTax).toBeCloseTo(23.4)
    expect(one.taxable).toBeCloseTo(3_305.64)
    const last = annual[19]
    const gross = 4_000 * 1.07 * (1.07 ** 20 - 1) / 0.07
    expect(last.hsa).toBeCloseTo(gross)
    expect(last.roth).toBeCloseTo(gross * 0.78)
    expect(last.traditional).toBeCloseTo(gross * 0.8)
    expect(last.taxable).toBeLessThan(last.roth)
    expect(last.hsaStateDrag).toBeCloseTo(0)
  })

  it('avoids taxing reinvested dividends again and supports a single contribution', () => {
    const { annual } = projectAccounts(us, { ...plan, recurring: false, growth: 0 })
    expect(annual[19].taxableExitTax).toBeCloseTo(0)
    expect(annual[19].taxable).toBeCloseTo(3_120 * 1.017 ** 20)
  })

  it('models CA HSA contribution, dividend and realization drag from active rules', () => {
    const ca = { ...plan, state: 'CA' as const }
    const { rates, annual } = projectAccounts(us, ca)
    expect(rates.hsaRate).toBeCloseTo(0.093)
    expect(annual[0].hsaDividendTax).toBeCloseTo(4_000 * 0.907 * 0.02 * 0.093)
    expect(annual[0].hsa).toBeCloseTo(4_000 * 0.907 * (1 + 0.07 * 0.907))
    expect(annual[19].hsaStateDrag).toBeGreaterThan(0)
    const draft = structuredClone(us)
    draft.states.CA.hsaStateTaxConformity = true
    expect(projectAccounts(draft, ca).annual[19].hsaStateDrag).toBeCloseTo(0)
  })

  it('keeps both bands when the initial contribution spans an ordinary bracket', () => {
    const { annual } = projectAccounts(us, { ...plan, income: 30_000, growth: 0, yieldRate: 0 })
    expect(annual[0].taxes.roth).toBeCloseTo(430)
    expect(annual[0].taxes.taxable).toBeCloseTo(430)
    expect(annual[0].roth).toBeCloseTo(3_570)
  })

  it('stacks a large exit at low wages, triggering all LTCG bands, NIIT and WA surtax', () => {
    const retirement = { ...plan, income: 40_000, years: 40, growth: 0.1, yieldRate: 0 }
    const fl = projectAccounts(us, retirement).annual[39]
    const wa = projectAccounts(us, { ...retirement, state: 'WA' }).annual[39]
    const gain = 3_520 * (1.1 * (1.1 ** 40 - 1) / 0.1 - 40)
    const federal = 496_050 * 0.15 + (gain - 521_600) * 0.2 + (gain - 160_000) * 0.038
    expect(fl.taxableExitTax).toBeCloseTo(federal)
    expect(wa.taxableExitTax).toBeCloseTo(federal + 70_000 + (gain - 1_290_000) * 0.099)
    expect(fl.taxes.taxable).toBeCloseTo(federal + 480 * 40)
    expect(wa.hsa).toBeCloseTo(fl.hsa)
  })
})

const nra: NraPlan = {
  principal: 150_000, years: 20, growth: 0.06, yieldRate: 0.02,
  usFee: 0.0003, irelandFee: 0.0007, w8ben: true,
}

describe('NRA withholding, fund fees and estate exposure', () => {
  it('uses the treaty rate only when eligible, and internal fund withholding for UCITS', () => {
    const x = compareNra(us, nra)
    expect(x.annual[0]).toMatchObject({ usWithheld: 300, ieWithheld: 450 })
    expect(x.annual[19].us).toBeCloseTo(150_000 * 1.0777 ** 20)
    expect(x.annual[19].ie).toBeCloseTo(150_000 * 1.0763 ** 20)
    expect(x.irelandUsEstateTax).toBe(0)
    const y = compareNra(us, { ...nra, w8ben: false })
    expect(y.annual[0].usWithheld).toBe(900)
    expect(y.annual[19].us).toBeLessThan(y.annual[19].ie)
    expect(y.annual[19].ie).toBe(x.annual[19].ie)
  })

  it('applies the credit once and preserves the bands on the full estate', () => {
    expect(estateExposure(us, 60_000).tax).toBe(0)
    expect(estateExposure(us, 60_001).tax).toBeCloseTo(0.26)
    expect(estateExposure(us, 150_000)).toEqual({ excess: 90_000, tax: 25_800, upperBound: 36_000 })
    expect(estateExposure(us, 1_100_000).tax - estateExposure(us, 1_000_000).tax).toBe(40_000)
    expect(compareNra(us, nra).futureEstate.tax).toBeGreaterThan(25_800)
  })

  it('uses revised rates in dividend and estate calculations', () => {
    const draft = structuredClone(us)
    draft.nraInvestment.cnUsTreatyDividendWht = 0.08
    draft.nraInvestment.nraEstateTaxExemption = 200_000
    const x = compareNra(draft, nra)
    expect(x.currentEstate.tax).toBe(0)
    expect(x.annual[0].usWithheld).toBe(240)
  })
})
