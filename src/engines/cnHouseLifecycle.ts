import { distributionCeiling, distributionRestriction } from './distribution'
import { annualRule } from './ruleResolver'
import type { CnRules } from '../data'
import { smartDefaults } from '../smartDefaults'
import { secondHandHousing } from './cnTaxEngine'

export const houseFacts = {
  houseProfitConfirmed:false, houseAnnualProfit:0, houseAnnualLossOffset:0,
  houseExitProfit:0, houseExitLossOffset:0, houseCustomDepreciation:false, houseTaxDepreciation:0,
  houseLimitDistribution:false, houseDistributable:0, houseCashLimit:false, houseCash:0,
  houseReduction:false, houseCapital:0, houseReserves:0, houseStandardCit:false,
}
export interface HouseLifecycleInput extends Partial<typeof houseFacts> {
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
  if (input.houseStandardCit || (!annualRule(rules, 'exp-cn-slpe').applicable && citRate === enterprise.effectiveCitRate))
    citRate = enterprise.standardCitRate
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
  // Annual inputs are after other adjustments, before this asset's tax depreciation.
  // Loss allowances are per-year ledger entries, never a balance reused on sale.
  const facts = { ...houseFacts, ...input }
  const taxDepreciation = years===0 ? 0 : facts.houseCustomDepreciation ? cents(Math.min(Math.max(0,facts.houseTaxDepreciation),price)) : depreciation
  const profit = Math.max(0,facts.houseAnnualProfit-facts.houseAnnualLossOffset)
  const rateFor = (income:number)=>income>enterprise.taxableIncomeCap ? enterprise.standardCitRate : citRate
  const taxOn = (income:number)=>cents(Math.max(0,income)*rateFor(income))
  const periods = Math.min(years,smart.companyHouseDepreciationYears)
  const annualDeduction = periods ? taxDepreciation/periods : 0
  const potentialShield = cents(taxDepreciation*citRate)
  const realizedShield = facts.houseProfitConfirmed
    ? cents((taxOn(profit)-taxOn(profit-annualDeduction))*periods) : null
  // Preserve the full-utilisation sensitivity for historical reports. The cash
  // scenario below excludes unsubstantiated relief.
  const depreciationSaving = realizedShield ?? potentialShield
  const landValueTax = landTax(gain, price, smart.landValueTaxBrackets)
  // The model assumes VAT and surtax on positive appreciation only.
  const vatSurtax = cents(Math.max(0, gain) * smart.companyHouseSellVatSurtaxRate)

  // 企业所得税法第十六条、实施条例第七十四条. Deduct the remaining basis
  // on sale, so earlier depreciation does not produce a second deduction.
  const bookValue = cents(price + deedTax - depreciation)
  const taxBasis = cents(price + deedTax - taxDepreciation)
  const taxableGain = cents(Math.max(0, salePrice - taxBasis - landValueTax - vatSurtax))
  const operating = facts.houseProfitConfirmed ? facts.houseExitProfit - facts.houseExitLossOffset : 0
  const combined = Math.max(0,cents(operating+taxableGain))
  const exitCitRate = rateFor(combined)
  const cliff = rateFor(operating) !== exitCitRate
  const cit = cents(taxOn(combined)-taxOn(operating))
  const bookProfit = cents(Math.max(0,salePrice-bookValue-landValueTax-vatSurtax-cit))
  const fen = (amount:number)=>BigInt(Math.round(Math.max(0,amount)*100))
  const restriction = distributionRestriction(facts.houseReduction?'applies':'none',
    facts.houseCapital>0 ? fen(facts.houseCapital) : null, fen(facts.houseReserves))
  const ceiling = distributionCeiling(restriction,fen(bookProfit),
    facts.houseCashLimit ? fen(facts.houseCash) : fen(bookProfit),
    facts.houseLimitDistribution ? fen(facts.houseDistributable) : null)
  // Unknown capital after a reduction prevents an executable distribution.
  const distribution = Number(ceiling??0n)/100
  const dividendTax = cents(distribution * enterprise.dividendIitRate)
  const stages = {
    purchase: {price,deedTax,initialBasis:cents(price+deedTax)},
    holding: {annualPropertyTax,propertyTax,profit,annualDeduction,depreciation,taxDepreciation,potentialShield,realizedShield},
    sale: {salePrice,bookValue,taxBasis,operating,taxableGain,combined,cliff,cit,exitCitRate,landValueTax,vatSurtax},
    distribution: {bookProfit,distribution,restriction,cashLimited:facts.houseCashLimit,retained:cents(bookProfit-distribution),dividendTax,limited:facts.houseLimitDistribution},
  }
  const company = {
    deedTax, annualPropertyTax, propertyTax, depreciation, depreciationSaving, landValueTax, vatSurtax,
    bookValue, taxBasis, realizedShield, cliff, taxableGain, exitCitRate, cit, dividendTax,
    total: cents(deedTax + propertyTax - depreciationSaving + landValueTax + vatSurtax + cit + dividendTax),
  }
  const stressTotal = cents(company.total + (realizedShield===null ? potentialShield : 0))
  return { price, salePrice, years, gain, citRate, personal, company, stages, stressTotal,
    stressDifference:cents(stressTotal-personal.total), difference: cents(company.total - personal.total) }
}
