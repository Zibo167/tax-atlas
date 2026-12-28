import { describe, expect, it } from 'vitest'
import rules from '../../../data/rules/cn-2026.json'
import { activeRules } from '../../studioModel'
import { calculateHouseLifecycle } from '../cnHouseLifecycle'

describe('公司与个人购房全周期税负', () => {
  const home = { companyBuyHousePrice: 5_000_000, houseHoldingYears: 5, houseAppreciationRate: 0.2 }
  const small = rules.smallLowProfitEnterprise.effectiveCitRate

  it('reconciles the 500万 preset, including the depreciated basis and distribution of after-tax profit', () => {
    const result = calculateHouseLifecycle(home, small, rules)
    expect(result.salePrice).toBe(6_000_000)
    expect(result.personal).toMatchObject({ deedTax: 50_000, propertyTax: 0, vat: 0, iit: 0, total: 50_000 })
    expect(result.company).toMatchObject({
      deedTax: 150_000, annualPropertyTax: 42_000, propertyTax: 210_000, depreciation: 1_250_000,
      depreciationSaving: 62_500, bookValue: 3_900_000, landValueTax: 300_000, vatSurtax: 56_000,
      taxableGain: 1_744_000, cit: 87_200, dividendTax: 331_360, total: 1_072_060,
    })
    expect(result.difference).toBe(1_022_060)
  })

  it.each([
    [-0.4, 0], [0, 0], [0.5, 150_000], [0.75, 250_000], [1, 350_000],
    [1.5, 600_000], [2, 850_000], [3, 1_450_000],
  ])('applies marginal land tax bands to appreciation of %s', (houseAppreciationRate, expected) => {
    const input = { ...home, companyBuyHousePrice: 1_000_000, houseAppreciationRate }
    expect(calculateHouseLifecycle(input, small, rules).company.landValueTax).toBe(expected)
  })

  it('does not tax a loss or depreciate the property beyond the full cost', () => {
    const loss = calculateHouseLifecycle({ ...home, houseAppreciationRate: -0.5 }, small, rules)
    expect(loss.company).toMatchObject({ vatSurtax: 0, cit: 0, dividendTax: 0 })
    const long = calculateHouseLifecycle({ ...home, houseHoldingYears: 35 }, small, rules)
    expect(long.company.depreciation).toBe(home.companyBuyHousePrice)
    expect(long.company.exitCitRate).toBe(rules.smallLowProfitEnterprise.standardCitRate)
  })

  it('tests personal exemptions independently and includes deed tax in the documented cost', () => {
    const other = calculateHouseLifecycle({ ...home, onlyResidence: false, personalHouseDeedRate: 0.02 }, small, rules)
    expect(other.personal).toMatchObject({ deedTax: 100_000, vat: 0, iit: 180_000, total: 280_000 })
    const early = calculateHouseLifecycle({ ...home, houseHoldingYears: 1 }, small, rules)
    expect(early.personal.vat).toBeCloseTo(6_000_000 * 0.03 / 1.03)
    expect(early.personal.iit).toBeGreaterThan(0)
    const two = calculateHouseLifecycle({ ...home, houseHoldingYears: 2 }, small, rules)
    expect(two.personal).toMatchObject({ vat: 0, iit: 190_000, exempt: false })
  })

  it('uses live Studio drafts and leaves the original rules unchanged', () => {
    const draft = activeRules('cn', {
      'smartPlanning.personalHouseMinDeedRate': 0.015,
      'smartPlanning.companyHouseDeedRate': 0.04,
      'smartPlanning.companyHousePropertyTaxDiscount': 0.2,
      'smartPlanning.companyHousePropertyTaxRate': 0.01,
      'smartPlanning.companyHouseDepreciationYears': 25,
      'smartPlanning.companyHouseSellVatSurtaxRate': 0.035,
      'smartPlanning.landValueTaxBrackets.0.rate': 0.25,
      'smallLowProfitEnterprise.dividendIitRate': 0.1,
    })
    const result = calculateHouseLifecycle(home, draft.smallLowProfitEnterprise.standardCitRate, draft)
    expect(result.personal.deedTax).toBe(75_000)
    expect(result.company).toMatchObject({
      deedTax: 200_000, propertyTax: 200_000, depreciationSaving: 250_000, vatSurtax: 35_000,
      landValueTax: 250_000, taxableGain: 1_515_000, cit: 378_750, dividendTax: 113_625,
    })
    expect(calculateHouseLifecycle(home, small, rules).company.landValueTax).toBe(300_000)
  })
})
