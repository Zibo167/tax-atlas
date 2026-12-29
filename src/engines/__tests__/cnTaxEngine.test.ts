import { describe, expect, it } from 'vitest'
import rules from '../../../data/rules/cn-2026.json'
import {
  annualTax, bonusTax, salaryBonus, coupleAllocation, businessTax, corporateTax, salaryDividendMix,
  smallScaleVat, compareEntities, entityCurve, sideSettlement, aShareDividend, equityIncentive,
  housingRental, secondHandHousing, foreignTaxCredit,
} from '../cnTaxEngine'

describe('全年一次性奖金与养老金', () => {
  const base = { total: 320_000, bonus: 80_000, insurance: 25_000, special: 12_000, pension: 0, other: 0 }

  it('uses one monthly quick deduction and includes the upper endpoint', () => {
    expect(bonusTax(36_000, rules)).toBe(1080)
    expect(bonusTax(36_001, rules)).toBeCloseTo(3390.1)
    for (const threshold of rules.annualBonusSeparate.cliffThresholds) {
      expect(bonusTax(threshold + 1, rules)).toBeGreaterThan(bonusTax(threshold, rules) + 1)
    }
  })
  it('matches exhaustive one-yuan search, including all salary and bonus offsets', () => {
    const result = salaryBonus({ ...base, other: 497 }, rules)
    const taxable = 222_503
    let minimum = Infinity
    for (let bonus = 0; bonus <= base.total; bonus++) {
      minimum = Math.min(minimum, annualTax(taxable - bonus, rules) + bonusTax(bonus, rules))
    }
    expect(result.combined.tax).toBeCloseTo(27_580.6)
    expect(result.current.tax).toBeCloseTo(19_520.3)
    expect(result.optimal.tax).toBeCloseTo(minimum)
    expect(result.curve.some(p => p.bonus === 144_001)).toBe(true)
  })
  it('avoids a 1-yuan cliff with a fixed package', () => {
    const result = salaryBonus({ ...base, total: 170_000, bonus: 36_001 }, rules)
    expect(result.optimal.bonus).toBe(36_000)
    expect(result.saving).toBeCloseTo(2310)
  })
  it('caps contributions and subtracts tax on principal at withdrawal, including low-income downside', () => {
    const high = salaryBonus({ ...base, total: 3_000_000, pension: 15_000 }, rules)
    expect(high.pension).toBe(12_000)
    expect(high.pensionSaving).toBe(5400)
    expect(high.withdrawalTax).toBe(360)
    expect(high.netPensionBenefit).toBe(5040)
    const low = salaryBonus({ ...base, total: 40_000, pension: 12_000 }, rules)
    expect(low.netPensionBenefit).toBe(-360)
  })
  it('applies edits and disables separate treatment immediately', () => {
    const draft = structuredClone(rules)
    draft.annualBonusSeparate.enabled = false
    draft.personalPension.annualCap = 2000
    const result = salaryBonus({ ...base, pension: 6000 }, draft)
    expect(result.current).toEqual(result.combined)
    expect(result.optimal).toEqual(result.combined)
    expect(result.pensionSaving).toBe(400)
    expect(result.curve).toHaveLength(0)
  })
})

describe('家庭分配', () => {
  const input = { taxableA: 50_000, taxableB: 500_000, children: 1, infants: 1, loan: 'single' as const, medical: 0 }
  it('assigns full deductions to the higher marginal rate', () => {
    const r = coupleAllocation(input, rules)
    expect(r.optimal.deductionB).toBe(60_000)
    expect(r.saving).toBeCloseTo(18_000 - 2480)
  })
  it('allows per-child 50/50 and exact equal splitting at a bracket boundary', () => {
    const r = coupleAllocation({ ...input, taxableA: 48_000, taxableB: 48_000, infants: 0, loan: 'none' }, rules)
    expect(r.allA.tax).toBe(3000)
    expect(r.optimal.tax).toBe(2160)
    expect(r.allocation[0].shareA).toBe(0.5)
  })
  it('splits mortgage only for two pre-marital loans and assigns one capped medical expense to one person', () => {
    const loans = { ...input, children: 0, infants: 0 }
    expect(coupleAllocation(loans, rules).options).toHaveLength(2)
    expect(coupleAllocation({ ...loans, loan: 'both' }, rules).options).toHaveLength(3)
    const medical = coupleAllocation({ ...loans, loan: 'none', medical: 125_000 }, rules)
    expect(medical.total).toBe(80_000)
    expect(medical.options).toHaveLength(2)
    expect(coupleAllocation({ ...loans, loan: 'none', medical: 15_001 }, rules).total).toBe(1)
  })
})

describe('个人、个体户与公司', () => {
  const base = { revenue: 350_000, salary: 0, costRate: 0.1, soleFees: 3000, companyFees: 12_000 }
  it('relieves only the first two million of business income', () => {
    expect(businessTax(2_000_000, rules).tax).toBe(317_250)
    expect(businessTax(2_400_000, rules).tax).toBe(457_250)
    const draft = structuredClone(rules)
    draft.individualBusiness.halfReductionCap = 90_000
    expect(businessTax(2_400_000, draft).relief).toBe(3750)
  })
  it('applies VAT to entire non-exempt quarters and halves surtax only when enabled', () => {
    const quarters = [300_000, 200_000, 310_000, 0]
    expect(smallScaleVat(quarters, rules, 2025)).toEqual({ vat: 3100, surtax: 186, taxableSales: 310_000 })
    expect(smallScaleVat(quarters, rules).vat).toBe(6100)
    const draft = structuredClone(rules)
    draft.smallScaleVat.sixTaxesTwoFeesHalfRelief = false
    draft.smallScaleVat.reducedRate = 0.02
    expect(smallScaleVat(quarters, draft, 2025).surtax).toBe(744)
    expect(smallScaleVat(quarters, draft).surtax).toBe(1164)
    const seasonal = compareEntities({ ...base, revenue: 800_000, peakShare: 0.5 }, rules)
    expect(seasonal.vat).toBe(4000)
  })
  it('does not move an exact VAT threshold across the cliff through floating-point noise', () => {
    expect(compareEntities({ ...base, year: 2025, revenue: 3_000_000, peakShare: 0.7 }, rules).vat).toBe(21_000)
    expect(compareEntities({ ...base, revenue: 3_000_000, peakShare: 0.7 }, rules).vat).toBe(30_000)
    expect(compareEntities({ ...base, revenue: 4_500_000, peakShare: 0.8 }, rules).vat).toBe(45_000)
  })
  it('does not duplicate the basic allowance or charge existing salary tax twice', () => {
    const sole = compareEntities(base, rules)
    expect(sole.personal.tax).toBe(27_080)
    expect(sole.personal.net).toBe(287_920)
    expect(sole.sole.taxable).toBe(252_000)
    const side = compareEntities({ ...base, salary: 300_000 }, rules)
    expect(side.sole.taxable).toBe(312_000)
    expect(side.personal.tax).toBe(annualTax(520_000, rules) - annualTax(240_000, rules))
  })
  it('tests the full-profit CIT cliff before and after compensation', () => {
    expect(corporateTax(3_000_000, rules).tax).toBe(150_000)
    expect(corporateTax(3_000_100, rules).tax).toBe(750_025)
    const result = salaryDividendMix(3_500_000, 0, rules)
    expect(result.allDividend.cit.overCap).toBe(true)
    expect(result.optimal.salary).toBe(500_000)
    expect(result.optimal.cit.tax).toBe(150_000)
    expect(result.optimal.dividendTax).toBe(570_000)
    expect(result.optimal.net).toBe(2_700_920)
  })
  it('selects a global salary/dividend optimum among all feasible whole-yuan salaries', () => {
    const profit = 552_122
    const salary = 120_000
    const result = salaryDividendMix(profit, salary, rules)
    let minimum = Infinity
    for (let s = 0; s <= profit; s++) {
      const wageTax = annualTax(60_000 + s, rules) - annualTax(60_000, rules)
      minimum = Math.min(minimum, wageTax + (profit - s) * (1 - 0.95 * 0.8))
    }
    expect(result.optimal.salary).toBe(240_000)
    expect(result.optimal.tax).toBeCloseTo(minimum)
    expect(salaryDividendMix(-500, 0, rules).optimal.net).toBe(-500)
  })
  it('locates crossover to one yuan and spans the full chart domain', () => {
    const { curve, breakEven } = entityCurve(base, rules)
    expect(curve[0].revenue).toBe(50_000)
    expect(curve.at(-1)?.revenue).toBe(3_500_000)
    expect(breakEven).toBeGreaterThan(0)
    const before = compareEntities({ ...base, revenue: breakEven! - 1 }, rules)
    const after = compareEntities({ ...base, revenue: breakEven! }, rules)
    expect(before.sole.net).toBeLessThanOrEqual(before.personal.net)
    expect(after.sole.net).toBeGreaterThan(after.personal.net)
    expect(entityCurve({ ...base, soleFees: 4_000_000 }, rules).breakEven).toBeNull()
  })
})

describe('副业预扣与汇算', () => {
  it.each([[800, 0], [2000, 240], [4000, 640], [25_000, 4000], [50_000, 10_000], [100_000, 25_000]])(
    'withholds labor payments of %i at source', (amount, expected) => {
      const r = sideSettlement({ salary: 0, deductions: 0, payments: [{ type: 'labor', count: 1, amount }] }, rules)
      expect(r.sidePrepaid).toBe(expected)
    })
  it('withholds per payment then computes annual income separately for manuscripts and royalties', () => {
    const result = sideSettlement({ salary: 0, deductions: 0, payments: [
      { type: 'labor', amount: 50_000, count: 1 },
      { type: 'manuscript', amount: 3000, count: 2 },
      { type: 'royalty', amount: 10_000, count: 1 },
    ] }, rules)
    expect(result.sideIncome).toBe(51_360)
    expect(result.refund).toBe(12_216)
  })
  it('shows a negative refund as balance due and honors actual salary withholding', () => {
    const r = sideSettlement({ salary: 1_260_000, deductions: 0, salaryPrepaid: 358_080,
      payments: [{ type: 'labor', amount: 10_000, count: 1 }] }, rules)
    expect(r.refund).toBe(-2000)
  })
})

describe('投资与财产', () => {
  it('includes one month and one year in the higher dividend tier', () => {
    expect(aShareDividend(10_000, 1, rules).tax).toBe(2000)
    expect(aShareDividend(10_000, 12, rules).tax).toBe(1000)
    expect(aShareDividend(10_000, 12.01, rules).tax).toBe(0)
  })
  it('does not take the basic allowance again for an equity incentive', () => {
    const r = equityIncentive(300_000, 100_000, rules)
    expect(r.separate).toBe(43_080 + 7480)
    expect(r.combined).toBe(68_080)
    const draft = structuredClone(rules)
    draft.propertyAndInvestment.equityIncentiveSeparateEnabled = false
    expect(equityIncentive(300_000, 100_000, draft).saving).toBe(0)
  })
  it('applies repair cap, expense tiers and monthly VAT threshold', () => {
    const r = housingRental(4000, 1200, rules)
    expect(r.repairsCarried).toBe(400)
    expect(r.propertyTax).toBe(160)
    expect(r.iit).toBe(224)
    expect(r.assessed).toBe(100)
    expect(housingRental(5000, 0, rules).iit).toBe(384)
    expect(housingRental(99_999, 0, rules).vat).toBe(0)
    expect(housingRental(100_000, 0, rules).vat).toBe(1500)
  })
  it('defaults to the 2026 rate and strips VAT before computing either form of income tax', () => {
    const deal = { price: 1_030_000, cost: 800_000, years: 1, onlyResidence: true }
    const r = secondHandHousing(deal, rules)
    expect(r).toMatchObject({ rate: 0.03, vat: 30_000, netPrice: 1_000_000, iit: 40_000, total: 70_000 })
    expect([r.assessedLow, r.assessedHigh]).toEqual([10_000, 20_000])
    const legacy = secondHandHousing({ ...deal, price: 1_050_000, useLegacyRate: true }, rules)
    expect(legacy).toMatchObject({ rate: 0.05, vat: 50_000, netPrice: 1_000_000, iit: 40_000, total: 90_000 })
  })
  it('uses the independent current and historical rates from the active rules', () => {
    const draft = structuredClone(rules)
    draft.propertyAndInvestment.secondHandHousing.vatLevyRate = 0.02
    draft.propertyAndInvestment.secondHandHousing.vatLegacyLevyRate = 0.04
    const deal = { price: 1_020_000, cost: 800_000, years: 1, onlyResidence: true }
    expect(secondHandHousing(deal, draft).vat).toBe(20_000)
    expect(secondHandHousing({ ...deal, useLegacyRate: true }, draft).vat).toBeCloseTo(1_020_000 * 0.04 / 1.04)
  })
  it.each([false, true])('preserves two- and five-year exemptions for useLegacyRate=%s', useLegacyRate => {
    const deal = { price: 1_050_000, cost: 800_000, onlyResidence: true, useLegacyRate }
    expect(secondHandHousing({ ...deal, years: 2 }, rules).total).toBe(50_000)
    expect(secondHandHousing({ ...deal, years: 5 }, rules).total).toBe(0)
    expect(secondHandHousing({ ...deal, years: 5, onlyResidence: false }, rules).total).toBe(50_000)
  })
  it('pools gains with dividends only within the same country', () => {
    const r = foreignTaxCredit([
      { country: 'US', gains: 1000, dividends: 0, paid: 0 },
      { country: 'us', gains: 0, dividends: 2000, paid: 750 },
      { country: 'FR', gains: 0, dividends: 5000, paid: 250 },
    ], rules)
    expect(r.countries).toHaveLength(2)
    expect(r.limit).toBe(1600)
    expect(r.credit).toBe(850)
    expect(r.due).toBe(750)
    expect(r.carry).toBe(150)
  })
})
