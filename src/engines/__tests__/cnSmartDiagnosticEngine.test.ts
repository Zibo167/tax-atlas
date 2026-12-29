import { describe, expect, it } from 'vitest'
import cn from '../../../data/rules/cn-2026.json'
import { smartPresets } from '../../planners/smartPresets'
import { activeRules } from '../../studioModel'
import { companyCarReference, smartDiagnostic, type SmartDiagnosticInput } from '../cnSmartDiagnosticEngine'

const base: SmartDiagnosticInput = {
  annualSalary: 0, annualBonus: 0, sideBusinessIncome: 0, hasIndependentBusiness: false,
  annualSocialSecurityPersonal: 0, currentHousingFundRate: 0.12, hainanEligible: false,
  housingMode: 'none', cityTier: 'tier1', monthlyHousingSpend: 0, childrenCount: 0,
  elderlyMode: 'none', continuingEduMode: 'none', medicalOutOfPocket: 0, charityDonation: 0,
  spouseTaxableBase: 0, considerPersonalPension: false, considerTaxAdvHealth: false,
  considerEnterpriseAnnuity: false, businessCostRate: 0, annualCompanyMaintenance: 6000,
  annualBusinessCarExpense: 0, carStrategy: 'personal', annualBusinessOfficeExpense: 0,
  companyBuyHousePrice: 0, houseHoldingYears: 5, houseAppreciationRate: 0.2,
}
const owner = { ...base, hasIndependentBusiness: true, sideBusinessIncome: 1_000_000 }

describe('收入分层与方案基线', () => {
  it.each([
    [0, 'low'], [150_000, 'low'], [150_001, 'middle'], [400_000, 'middle'],
    [400_001, 'high'], [1_000_000, 'high'], [1_000_001, 'ultra'],
  ] as const)('classifies gross income of %i as %s', (annualSalary, tier) => {
    const result = smartDiagnostic({ ...base, annualSalary }, cn)
    expect(result.tier).toBe(tier)
    expect(result.rateDrop).toBeCloseTo(annualSalary ? result.saving / annualSalary : 0)
  })

  it('uses both the first taxable bracket and the editable gross thresholds', () => {
    const v = { ...base, annualSalary: 151_000, annualSocialSecurityPersonal: 55_000 }
    expect(smartDiagnostic(v, cn)).toMatchObject({ taxable: 36_000, tier: 'low' })
    expect(smartDiagnostic({ ...v, annualBonus: 1 }, cn).tier).toBe('middle')
    const draft = activeRules('cn', { 'smartPlanning.lowIncomeMax': 160_000 })
    expect(smartDiagnostic({ ...base, annualSalary: 151_000 }, draft).tier).toBe('low')
  })

  it('combines wages, bonus and 80% of labor income, distinguishing refunds from savings', () => {
    const result = smartDiagnostic({ ...base, annualSalary: 70_000, annualBonus: 10_000,
      annualSocialSecurityPersonal: 5000, sideBusinessIncome: 20_000 }, cn)
    expect(result).toMatchObject({ gross: 100_000, taxable: 31_000, saving: 0 })
    expect(result.baseline).toMatchObject({ tax: 930, net: 94_070 })
    expect(result.settlement).toMatchObject({ salaryTax: 450, sidePrepaid: 3200, refund: 2720 })
    expect(result.playbook.find(item => item.id === 'refund')?.saving).toBe(0)
  })
})

describe('个人扣除、年终奖与家庭统筹', () => {
  it('dissuades pension contributions at both zero and 3% marginal rates', () => {
    const novice = smartDiagnostic(smartPresets[0].input, cn)
    expect(novice).toMatchObject({ tier: 'low', baseline: { tax: 1080 }, optimized: { tax: 0 } })
    const first = smartDiagnostic({ ...base, annualSalary: 96_000, considerPersonalPension: true }, cn)
    expect(first.personal.marginalRate).toBe(0.03)
    for (const result of [novice, first]) {
      expect(result.personal).toMatchObject({ pension: 0, withdrawalTax: 0, netPensionSaving: 0 })
      expect(result.playbook.find(item => item.id === 'pension')?.condition).toContain('不建议盲存')
    }
  })

  it('reprices the bonus after funding a pension and quotes savings net of withdrawal tax', () => {
    const v = { ...base, annualSalary: 200_000, considerPersonalPension: true }
    const result = smartDiagnostic(v, cn)
    expect(result.personal).toMatchObject({
      salary: 164_000, bonus: 36_000, tax: 7760, pension: 12_000, pensionSaving: 1200,
      withdrawalTax: 360, netPensionSaving: 840,
    })
    expect(result.playbook.find(item => item.id === 'pension')?.saving).toBe(840)
    const draft = activeRules('cn', { 'annualBonusSeparate.enabled': false, 'personalPension.annualCap': 6000 })
    expect(smartDiagnostic(v, draft).personal).toMatchObject({ bonus: 0, tax: 10_880, netPensionSaving: 420 })
  })

  it.each([
    ['tier1', 'rent', 18_000, 600], ['tier2', 'rent', 13_200, 120], ['tier3', 'mortgage', 12_000, 240],
  ] as const)('chooses only one housing deduction in %s', (cityTier, housing, special, advantage) => {
    const result = smartDiagnostic({ ...base, annualSalary: 200_000, housingMode: 'both', cityTier }, cn)
    expect(result.deductions).toMatchObject({ housing, special })
    expect(result.effects).toMatchObject({ housing: special * 0.1, housingAdvantage: advantage })
  })

  it('counts infants once, applies the illness floor and ceiling, and prices all seven categories', () => {
    const v: SmartDiagnosticInput = { ...base, annualSalary: 500_000, childrenCount: 2, infantsCount: 1,
      elderlyMode: 'shared', continuingEduMode: 'cert', housingMode: 'mortgage', medicalOutOfPocket: 200_000 }
    const result = smartDiagnostic(v, cn)
    expect(result.deductions.special).toBe(24_000 + 24_000 + 18_000 + 3600 + 12_000 + 80_000)
    const draft = activeRules('cn', { 'specialAdditionalDeductions.infantCareMonthly': 2500 })
    const next = smartDiagnostic({ ...v, medicalOutOfPocket: 15_001 }, draft)
    expect(next.deductions.special).toBe(24_000 + 30_000 + 18_000 + 3600 + 12_000 + 1)
  })

  it('gives the child deduction to the higher-rate spouse without counting it twice', () => {
    const result = smartDiagnostic({ ...base, annualSalary: 96_000, spouseTaxableBase: 560_000, childrenCount: 1 }, cn)
    expect(result.personal).toMatchObject({ deductionA: 0, deductionB: 24_000, coupleSaving: 6480 })
    expect(result.deductions.allocation[0].shareA).toBe(0)
    expect(result.baseline.tax).toBe(98_160)
    expect(result.optimized.tax).toBe(90_960)
    expect(result.playbook.find(item => item.id === 'couple')?.saving).toBe(6480)
  })

  it('computes fund headroom, health and annuity independently, including their cash costs', () => {
    const v = { ...base, annualSalary: 200_000, currentHousingFundRate: 0.08, considerTaxAdvHealth: true,
      considerEnterpriseAnnuity: true }
    const result = smartDiagnostic(v, cn)
    expect(result.deductions).toMatchObject({ health: 2400, annuity: 8000, fund: 8000 })
    expect(result.effects).toMatchObject({ health: 240, annuity: 800, fund: 800 })
    expect(result.optimized).toMatchObject({ tax: 7120, payments: 18_400, net: 174_480 })
    const draft = activeRules('cn', {
      'smartPlanning.housingFundBaseMonthlyMax': 15_000, 'smartPlanning.housingFundMaxRate': 0.1,
      'smartPlanning.taxAdvHealthInsuranceAnnualCap': 1200, 'smartPlanning.enterpriseAnnuityIndividualRateCap': 0.02,
    })
    expect(smartDiagnostic(v, draft).deductions).toMatchObject({ health: 1200, annuity: 3600, fund: 3600 })
  })

  it('caps qualifying donations at 30% of the pre-gift taxable base after choosing the bonus', () => {
    const v = { ...base, annualSalary: 180_000, charityDonation: 100_000 }
    const result = smartDiagnostic(v, cn)
    expect(result.personal).toMatchObject({ bonus: 36_000, charity: 25_200, taxable: 58_800, tax: 4440 })
    const draft = activeRules('cn', { 'smartPlanning.charityDeductionIncomeRatio': 0.2 })
    expect(smartDiagnostic(v, draft).personal.charity).toBe(16_800)
  })

  it('limits Hainan relief to eligible income at or above the active threshold', () => {
    const v = { ...base, annualSalary: 1_500_000, hainanEligible: true }
    expect(smartDiagnostic(v, cn).personal).toMatchObject({ bonus: 144_000, salaryTax: 194_400, tax: 208_590 })
    const changed = activeRules('cn', { 'smartPlanning.hainanCapRate': 0.2 })
    expect(smartDiagnostic(v, changed).personal).toMatchObject({ salaryTax: 259_200, tax: 273_390 })
    const draft = activeRules('cn', { 'annualBonusSeparate.enabled': false })
    expect(smartDiagnostic(v, draft).personal).toMatchObject({ taxable: 1_440_000, tax: 216_000, hainanSaving: 250_080 })
    expect(smartDiagnostic({ ...v, hainanEligible: false }, draft).personal.tax).toBe(466_080)
    const raised = activeRules('cn', { 'smartPlanning.hainanMinIncome': 1_500_001 })
    expect(smartDiagnostic(v, raised).personal.hainanSaving).toBe(0)
    expect(smartDiagnostic({ ...v, annualSalary: 300_000 }, cn).personal.hainanSaving).toBe(0)
  })
})

describe('独立经营、公司薪红与车房合规', () => {
  it('excludes C and D for employees and never reclassifies wages without actual business receipts', () => {
    for (const v of [
      { ...base, annualSalary: 900_000 }, { ...base, annualSalary: 900_000, hasIndependentBusiness: true },
      { ...owner, hasIndependentBusiness: false },
    ]) {
      const result = smartDiagnostic(v, cn)
      expect(result.plans.slice(2)).toEqual([null, null])
      expect(result.soleReason).toContain('严禁把劳动关系伪装成个体户')
      expect(result.playbook.some(item => item.id === 'sole' || item.id === 'company')).toBe(false)
      expect(['A', 'B']).toContain(result.best.id)
    }
  })

  it('combines the primary salary with a genuine side business and takes one basic deduction', () => {
    const result = smartDiagnostic(smartPresets[2].input, cn)
    expect(result.baseline.tax).toBe(67_080)
    expect(result.sole).toMatchObject({ taxable: 293_900, relief: 24_140, iit: 24_140, personal: { tax: 4320 } })
    expect(result.best).toMatchObject({ id: 'C', tax: 28_460, maintenance: 3600, net: 419_040 })
    expect(smartDiagnostic({ ...owner, sideBusinessIncome: 300_000 }, cn).company).toBeNull()
  })

  it('tests quarterly VAT, half surtax, the relief ceiling and small-scale scope', () => {
    const edge = { ...owner, sideBusinessIncome: 1_200_000 }
    expect(smartDiagnostic(edge, { ...cn, taxYear: 2025 }).vat).toBe(0)
    expect(smartDiagnostic(edge, cn)).toMatchObject({ vat: 12_000, surtax: 420 })
    const above = smartDiagnostic({ ...owner, sideBusinessIncome: 2_800_000 }, cn)
    expect(above).toMatchObject({ vat: 28_000, surtax: 1680 })
    expect(above.sole).toMatchObject({ taxable: 2_734_720, relief: 317_250, iit: 574_402 })
    expect(smartDiagnostic({ ...owner, sideBusinessIncome: 5_000_001 }, cn).plans.slice(2)).toEqual([null, null])
  })

  it('uses low salary and bonus bands before distributing profits at 5% plus 20% of the remainder', () => {
    const result = smartDiagnostic(owner, cn)
    expect(result.plans.map(plan => plan?.id)).toEqual(['A', 'B', 'C', 'D'])
    expect(result.company).toMatchObject({
      profit: 994_000, pay: 504_000, personal: { salary: 360_000, bonus: 144_000, tax: 57_270 },
      remaining: 490_000, citTax: 24_500, dividend: 465_500, dividendTax: 93_100,
      mixSaving: 63_690, plan: { tax: 174_870, net: 819_130 },
    })
    expect(result.company!.combinedRate).toBeCloseTo(0.24)
  })

  it('checks the exact profit cliff and full 40% burden if compensation cannot improve the result', () => {
    const result = smartDiagnostic({ ...owner, sideBusinessIncome: 3_700_000 }, cn)
    expect(result.company).toMatchObject({ cliff: true, pay: 691_780, remaining: 3_000_000, citTax: 150_000 })
    expect(result.playbook.find(item => item.id === 'cliff')?.risk).toBe('conditional')
    const draft = activeRules('cn', { 'smallLowProfitEnterprise.taxableIncomeCap': 100_000 })
    const over = smartDiagnostic({ ...owner, annualSalary: 2_000_000 }, draft)
    expect(over.company!.combinedRate).toBeCloseTo(0.4)
    expect(over.company).toMatchObject({ pay: 0, remaining: 994_000, citTax: 248_500 })
  })

  it('converts the VAT-inclusive company car cost once and follows edited limits', () => {
    expect(companyCarReference(113_000, cn)).toEqual({ annualDepreciation: 28_250, vat: 13_000, withinImmediateCap: true })
    const draft = activeRules('cn', {
      'smartPlanning.companyCarVatRate': 0.1, 'smartPlanning.companyCarDepreciationYears': 5,
      'smartPlanning.companyCarImmediateCap': 100_000,
    })
    expect(companyCarReference(110_000, draft)).toEqual({ annualDepreciation: 22_000, vat: 10_000, withinImmediateCap: false })
  })

  it('deducts documented costs once and charges monthly lease IIT only on the rental portion', () => {
    const v = { ...owner, annualBusinessCarExpense: 60_000, annualBusinessOfficeExpense: 72_000 }
    const fleet = smartDiagnostic({ ...v, carStrategy: 'companyCar' }, cn).company!
    expect(fleet).toMatchObject({ profit: 862_000, carSaving: 14_400, officeSaving: 17_280, leaseTax: 0 })
    const leased: SmartDiagnosticInput = { ...v, carStrategy: 'privateCarForBusiness' }
    const full = smartDiagnostic(leased, cn).company!
    expect(full).toMatchObject({ lease: 60_000, leaseTax: 9600, carSaving: 4800 })
    expect(full.plan.tax - fleet.plan.tax).toBe(9600)
    expect(fleet.plan.net - full.plan.net).toBe(9600)
    const partial = smartDiagnostic({ ...leased, annualPrivateCarLease: 36_000 }, cn).company!
    expect(partial).toMatchObject({ leaseTax: 5280, carSaving: 9120 })
    const draft = activeRules('cn', { 'smartPlanning.privateCarLeaseTaxRate': 0.1 })
    expect(smartDiagnostic(leased, draft).company!.leaseTax).toBe(4800)
  })

  it('keeps the five-year house stress test separate from annual burden and cash flow', () => {
    const v = smartPresets[4].input
    const result = smartDiagnostic(v, cn)
    const without = smartDiagnostic({ ...v, companyBuyHousePrice: 0 }, cn)
    expect(without.house).toBeNull()
    expect(result.plans).toEqual(without.plans)
    expect(result.house).toMatchObject({
      years: 5, salePrice: 6_000_000, personal: { total: 50_000 },
      company: { propertyTax: 210_000, landValueTax: 300_000, total: 1_072_060 }, difference: 1_022_060,
    })
  })

  it('ranks quantified strategies with legal citations and flags personal or family title as a red line', () => {
    const { playbook } = smartDiagnostic(smartPresets[3].input, cn)
    const savings = playbook.map(item => item.saving)
    expect(savings).toEqual([...savings].sort((a, b) => b - a))
    expect(new Set(playbook.map(item => item.risk))).toEqual(new Set(['safe', 'conditional', 'redline']))
    expect(playbook.every(item => item.citation && item.condition && item.title)).toBe(true)
    const warning = playbook.find(item => item.citation === '财税〔2008〕83号')
    expect(warning).toMatchObject({ risk: 'redline', saving: 0 })
    expect(warning?.condition).toMatch(/个人.*家属/)
  })
})
