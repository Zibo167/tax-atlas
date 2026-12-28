import type { CnRules } from '../data'
import { smartDefaults } from '../smartDefaults'
import { secondHandHousing } from './cnTaxEngine'

export interface HouseLifecycleInput {
  companyBuyHousePrice: number
  houseHoldingYears: number
  houseAppreciationRate: number
  personalHouseDeedRate?: number
  onlyResidence?: boolean
}

const cents = (n: number) => Math.round(n * 100) / 100

// 土地增值税暂行条例第七条. Each band applies only to the gain within it.
// Use the original price as the stress-test deduction base in the absence
// of a property appraisal or an approved invoice-based adjustment.
function landTax(gain: number, price: number, bands: typeof smartDefaults.landValueTaxBrackets) {
  return cents(bands.reduce((tax, { min, max, rate }) => {
    const upper = max === null ? gain : Math.min(gain, price * max)
    return tax + Math.max(0, upper - price * min) * rate
  }, 0))
}

export function calculateHouseLifecycle(input: HouseLifecycleInput, citRate: number, rules: CnRules) {
  const smart = { ...smartDefaults, ...rules.smartPlanning }
  const enterprise = rules.smallLowProfitEnterprise
  const price = cents(Math.max(0, input.companyBuyHousePrice))
  const years = Math.max(0, Math.floor(input.houseHoldingYears))
  const salePrice = cents(price * Math.max(0, 1 + input.houseAppreciationRate))
  const gain = cents(salePrice - price)

  const deedRate = Math.min(smart.personalHouseMaxDeedRate,
    Math.max(smart.personalHouseMinDeedRate, input.personalHouseDeedRate ?? smart.personalHouseMinDeedRate))
  const personalDeed = cents(price * deedRate)
  const sale = secondHandHousing({
    price: salePrice, cost: price + personalDeed, years, onlyResidence: input.onlyResidence ?? true,
  }, rules)
  const vat = cents(sale.vat)
  const iit = cents(sale.iit)
  const personal = {
    deedRate, deedTax: personalDeed, propertyTax: 0, vat, iit, exempt: sale.exempt,
    total: cents(personalDeed + vat + iit),
  }

  const deedTax = cents(price * smart.companyHouseDeedRate)
  const annualPropertyTax = cents(price * (1 - smart.companyHousePropertyTaxDiscount) * smart.companyHousePropertyTaxRate)
  const propertyTax = cents(annualPropertyTax * years)
  const depreciation = cents(price * Math.min(1, years / smart.companyHouseDepreciationYears))
  const depreciationSaving = cents(depreciation * citRate)
  const landValueTax = landTax(gain, price, smart.landValueTaxBrackets)
  // The model assumes VAT and surtax on positive appreciation only.
  const vatSurtax = cents(Math.max(0, gain) * smart.companyHouseSellVatSurtaxRate)

  // 企业所得税法第十六条、实施条例第七十四条. Deduct the remaining basis
  // on sale, so earlier depreciation does not produce a second deduction.
  const bookValue = cents(price + deedTax - depreciation)
  const taxableGain = cents(Math.max(0, salePrice - bookValue - landValueTax - vatSurtax))
  const exitCitRate = taxableGain > enterprise.taxableIncomeCap ? enterprise.standardCitRate : citRate
  const cit = cents(taxableGain * exitCitRate)
  const dividendTax = cents((taxableGain - cit) * enterprise.dividendIitRate)
  const company = {
    deedTax, annualPropertyTax, propertyTax, depreciation, depreciationSaving, landValueTax, vatSurtax,
    bookValue, taxableGain, exitCitRate, cit, dividendTax,
    total: cents(deedTax + propertyTax - depreciationSaving + landValueTax + vatSurtax + cit + dividendTax),
  }
  return { price, salePrice, years, gain, citRate, personal, company, difference: cents(company.total - personal.total) }
}
