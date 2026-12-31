import type { CnRules } from '../data'
import { annualRule, ruleNotices, resolveRule } from './ruleResolver'
import { smartDefaults } from '../smartDefaults'
import { calculateHouseLifecycle, type HouseLifecycleInput } from './cnHouseLifecycle'
import {
  annualTax, bonusTax, businessTax, corporateRate, corporateTax, coupleAllocation, optimizeSalaryBonus, salaryEdges,
  sideSettlement,
} from './cnTaxEngine'
import { estimatedQuarters, quarterlyVat, type Transaction } from './cnVat'
import { buildPlaybook } from './cnSmartPlaybook'

export const actualDefaults = {
  actualEnabled:false, actualSeparateBonus:false, actualUseKnownTax:false, actualKnownTax:0,
  actualChildren:0, actualElderly:0, actualHousing:0, actualOther:0, actualPension:0, actualAnnuity:0,
  spouseChildren:0, spouseElderly:0, spouseHousing:0, spouseOther:0, spousePension:0, spouseAnnuity:0,
}
export interface SmartDiagnosticInput extends HouseLifecycleInput, Partial<typeof actualDefaults> {
  annualSalary: number
  annualBonus: number
  sideBusinessIncome: number
  transaction?: Transaction
  hasIndependentBusiness: boolean
  annualSocialSecurityPersonal: number
  currentHousingFundRate: number
  housingFundBaseMonthly?: number
  hainanEligible: boolean
  housingMode: 'none' | 'rent' | 'mortgage' | 'both'
  cityTier: 'tier1' | 'tier2' | 'tier3'
  monthlyHousingSpend: number
  childrenCount: number
  infantsCount?: number // subset of childrenCount
  elderlyMode: 'none' | 'onlyChild' | 'shared'
  continuingEduMode: 'none' | 'degree' | 'cert'
  medicalOutOfPocket: number
  charityDonation: number
  spouseTaxableBase: number
  considerPersonalPension: boolean
  considerTaxAdvHealth: boolean
  considerEnterpriseAnnuity: boolean
  businessCostRate: number
  annualCompanyMaintenance: number
  annualSoleMaintenance?: number
  annualBusinessCarExpense: number
  annualPrivateCarLease?: number // portion of annualBusinessCarExpense paid as rent
  carStrategy: 'personal' | 'privateCarForBusiness' | 'companyCar'
  annualBusinessOfficeExpense: number
}

export type IncomeTier = 'low' | 'middle' | 'high' | 'ultra'
const cents = (n: number) => Math.round(n * 100) / 100
const positive = (n: number) => Math.max(0, n)

export function housingFundBase(input: SmartDiagnosticInput, rules: CnRules) {
  const { housingFundBaseMonthlyMax } = { ...smartDefaults, ...rules.smartPlanning }
  return cents(Math.min(input.housingFundBaseMonthly ?? input.annualSalary / 12, housingFundBaseMonthlyMax))
}

// The annual comparison accepts depreciation plus running costs. This
// optional conversion is kept separate to avoid booking the purchase twice.
export function companyCarReference(price: number, cn: CnRules) {
  const s = cn.smartPlanning
  const vat = cents(price * s.companyCarVatRate / (1 + s.companyCarVatRate))
  return {
    annualDepreciation: cents(price / s.companyCarDepreciationYears),
    withinImmediateCap: price <= s.companyCarImmediateCap,
    vat,
  }
}

function deductions(v: SmartDiagnosticInput, cn: CnRules) {
  const d = cn.specialAdditionalDeductions
  const s = { ...smartDefaults, ...cn.smartPlanning }
  const rent = d.housingRentMonthlyTiers[v.cityTier] * 12
  const loan = d.housingLoanMonthly * 12
  const housing = v.housingMode === 'both' ? (rent >= loan ? 'rent' : 'mortgage') : v.housingMode
  const rentDeduction = housing === 'rent' ? rent : 0
  const elderly = 12 * (v.elderlyMode === 'onlyChild' ? d.elderlyOnlyChildMonthly
    : v.elderlyMode === 'shared' ? d.elderlySharedMaxMonthly : 0)
  const education = v.continuingEduMode === 'degree' ? 12 * d.continuingEducationDegreeMonthly
    : v.continuingEduMode === 'cert' ? d.continuingEducationCertAnnual : 0
  const infants = Math.min(v.childrenCount, v.infantsCount ?? 0)
  const children = v.childrenCount - infants
  const base = housingFundBase(v, cn) * 12
  const fund = cents(base * positive(s.housingFundMaxRate - Math.max(s.housingFundMinRate, v.currentHousingFundRate)))
  const annuity = v.considerEnterpriseAnnuity ? cents(base * s.enterpriseAnnuityIndividualRateCap) : 0
  const health = v.considerTaxAdvHealth ? s.taxAdvHealthInsuranceAnnualCap : 0
  const spouseBase = positive(v.spouseTaxableBase - cn.comprehensiveIncome.basicDeductionAnnual)
  const fixed = rentDeduction + elderly + education
  const family = coupleAllocation({
    taxableA: v.annualSalary + v.annualBonus - cn.comprehensiveIncome.basicDeductionAnnual
      - v.annualSocialSecurityPersonal - fixed - fund - health - annuity,
    taxableB: spouseBase, children, infants, loan: housing === 'mortgage' ? 'single' : 'none',
    medical: v.medicalOutOfPocket,
  }, cn)
  // Reprice each legal allocation after bonus optimization and any regional relief.
  const options = v.spouseTaxableBase ? family.options : [family.allA]
  return { housing, rent, loan, rentDeduction, elderly, education, family, options,
    fixed, special: fixed + family.total, fund, annuity, health, spouseTax: family.allA.taxB }
}

type Deductions = ReturnType<typeof deductions>
type PersonalContext = {
  wages: number
  labor?: number
  ownerProfit?: number // sole proprietor with no other comprehensive income
  hainan: boolean
}

function personalTax(v: SmartDiagnosticInput, cn: CnRules, d: Deductions, context: PersonalContext) {
  const { ownerProfit, wages, labor = 0, hainan } = context
  const pension = cn.personalPension
  const capRate = hainan ? cn.smartPlanning.hainanCapRate : 1
  const owner = ownerProfit !== undefined
  const income = owner ? ownerProfit - cn.individualBusiness.ownerBasicDeductionAnnual
    : wages + labor - cn.comprehensiveIncome.basicDeductionAnnual
  const base = income - v.annualSocialSecurityPersonal - d.fixed - d.annuity - d.health - d.fund
  function assess(deduction: number, contribution: number) {
    const beforeGift = base - deduction - contribution
    if (ownerProfit === undefined) {
      return optimizeSalaryBonus(wages, beforeGift, cn, { donation: v.charityDonation, capRate, current: v.annualBonus })
    }
    const charity = cents(Math.min(v.charityDonation, positive(beforeGift) * cn.smartPlanning.charityDeductionIncomeRatio))
    const taxable = cents(positive(beforeGift - charity))
    const gross = cents(businessTax(taxable, cn).tax)
    const tax = Math.min(gross, cents(taxable * capRate))
    return { bonus: 0, salary: 0, taxable, charity, salaryTax: 0, separateTax: 0,
      hainanSaving: cents(gross - tax), tax }
  }
  function evaluate(option: Deductions['options'][number]) {
    const before = assess(option.deductionA, 0)
    const schedule = owner ? cn.individualBusiness : cn.comprehensiveIncome
    const rate = schedule.brackets.find(row => row.max === null || before.taxable <= row.max)!.rate
    const relief = owner && before.taxable <= cn.individualBusiness.halfReductionCap
      ? cn.individualBusiness.halfReductionFactor : 0
    const marginalRate = before.hainanSaving ? capRate : before.taxable ? rate * (1 - relief) : 0
    const consider = v.considerPersonalPension && marginalRate > pension.withdrawalTaxRate
    const after = consider ? assess(option.deductionA, pension.annualCap) : before
    const cost = cents(pension.annualCap * pension.withdrawalTaxRate)
    const adopt = consider && cents(before.tax - after.tax) > cost
    const split = adopt ? after : before
    const pensionSaving = cents(before.tax - split.tax)
    const withdrawalTax = adopt ? cost : 0
    return {
      ...split, marginalRate, pension: adopt ? pension.annualCap : 0, withdrawalTax, pensionSaving,
      netPensionSaving: cents(pensionSaving - withdrawalTax), spouseTax: option.taxB,
      deductionA: option.deductionA, deductionB: option.deductionB,
      total: cents(split.tax + option.taxB), extraPayments: cents(d.fund + d.annuity + d.health + (adopt ? pension.annualCap : 0)),
    }
  }
  const allA = evaluate(d.family.allA)
  let best = allA
  for (const option of d.options) {
    if (!option.deductionB) continue
    const result = evaluate(option)
    if (result.total < best.total) best = result
  }
  return { ...best, coupleSaving: cents(allA.total - best.total) }
}

function leaseTax(v: SmartDiagnosticInput, cn: CnRules) {
  const r = cn.propertyAndInvestment.housingRental
  const lease = v.carStrategy === 'privateCarForBusiness'
    ? Math.min(v.annualPrivateCarLease ?? v.annualBusinessCarExpense, v.annualBusinessCarExpense) : 0
  const monthly = lease / 12
  const base = monthly <= r.standardExpenseThreshold ? positive(monthly - r.standardFlatDeduction)
    : monthly * (1 - r.standardPercentDeduction)
  return { lease, leaseTax: cents(12 * cents(base * cn.smartPlanning.privateCarLeaseTaxRate)) }
}

// Grid vertices are the intersections of salary, bonus, donation and CIT
// boundaries. A regular step would skip narrow brackets and the full-profit cliff.
function optimizeCompany(profit: number, v: SmartDiagnosticInput, cn: CnRules, d: Deductions) {
  const cit = cn.smallLowProfitEnterprise
  const s = cn.smartPlanning
  const wages = v.annualSalary + v.annualBonus
  const maxPay = positive(profit)
  const grid = new Set([0, maxPay])
  function add(value: number) {
    if (value > 0 && value < maxPay) grid.add(cents(value))
  }
  add(profit - cit.taxableIncomeCap)
  if (v.hainanEligible) add(s.hainanMinIncome - wages)
  const bonuses = [0]
  if (cn.annualBonusSeparate.enabled) {
    for (const { max } of cn.annualBonusSeparate.monthlyBrackets) {
      if (max !== null) bonuses.push(max * 12)
    }
  }
  const offsets = salaryEdges(v.charityDonation, cn)
  const fixed = cn.comprehensiveIncome.basicDeductionAnnual + v.annualSocialSecurityPersonal
    + d.fixed + d.fund + d.annuity + d.health - wages
  for (const bonus of bonuses) {
    add(bonus - wages)
    for (const { deductionA } of d.options) {
      for (const offset of offsets) {
        const pay = fixed + deductionA + bonus + offset
        add(pay)
        if (v.considerPersonalPension) add(pay + cn.personalPension.annualCap)
      }
    }
  }
  function evaluate(pay: number) {
    const remaining = cents(positive(profit - pay))
    const corporate = corporateTax(remaining, cn)
    const citTax = cents(corporate.tax)
    const dividend = cents(remaining - citTax)
    const dividendTax = cents(dividend * cit.dividendIitRate)
    const personal = personalTax(v, cn, d, { wages: wages + pay,
      hainan: v.hainanEligible && wages + pay >= s.hainanMinIncome })
    return { pay, remaining, citRate: corporate.rate, citTax, dividend, dividendTax, personal,
      combinedRate: 1 - (1 - corporate.rate) * (1 - cit.dividendIitRate),
      tax: cents(personal.total + citTax + dividendTax) }
  }
  const allDividend = evaluate(0)
  let optimal = allDividend
  for (const pay of grid) {
    const candidate = evaluate(pay)
    if (candidate.tax < optimal.tax || candidate.tax === optimal.tax && pay < optimal.pay) optimal = candidate
  }
  return { ...optimal, profit, mixSaving: cents(allDividend.tax - optimal.tax), cliff: profit > cit.taxableIncomeCap && annualRule(cn, 'exp-cn-slpe').applicable }
}

export type Priority = 'tax' | 'net' | 'original'

// Rebuild what was claimed without re-optimising the split or the allocation.
function currentBaseline(v:SmartDiagnosticInput, cn:CnRules, labor:number, disposable:number, planTax:number, planNet:number) {
  if (!v.actualEnabled) return null
  const a = { ...actualDefaults, ...v }
  const separate = a.actualSeparateBonus && cn.annualBonusSeparate.enabled
  const basic = cn.comprehensiveIncome.basicDeductionAnnual
  const pension = (paid:number)=>Math.min(paid,cn.personalPension.annualCap)
  const own = a.actualChildren+a.actualElderly+a.actualHousing+a.actualOther+pension(a.actualPension)+a.actualAnnuity
  const spouse = a.spouseChildren+a.spouseElderly+a.spouseHousing+a.spouseOther+pension(a.spousePension)+a.spouseAnnuity
  const bonus = separate ? bonusTax(a.annualBonus,cn) : 0
  const wageTax = annualTax(positive(a.annualSalary+(separate?0:a.annualBonus)+labor-basic-a.annualSocialSecurityPersonal-own),cn)
  const spouseTax = annualTax(positive(a.spouseTaxableBase-basic-spouse),cn)
  const tax = cents(a.actualUseKnownTax?a.actualKnownTax:wageTax+bonus+spouseTax)
  const payments = cents(a.actualPension+a.actualAnnuity+a.spousePension+a.spouseAnnuity)
  const net = cents(disposable-tax-payments)
  const basis = a.actualUseKnownTax ? '按已知家庭全年实际税额' : separate ? '按已单独计税的原奖金金额' :
    a.actualSeparateBonus ? '单独计税不在有效期，已并入重算' : '奖金并入'
  return {tax, net, payments, basis, own, spouse, savingVsB:cents(tax-planTax), cashChangeVsB:cents(planNet-net)}
}

function assessPlans(v: SmartDiagnosticInput, cn: CnRules, priority: Priority) {
  const s = { ...smartDefaults, ...cn.smartPlanning }
  const wages = v.annualSalary + v.annualBonus
  const revenue = v.sideBusinessIncome
  const gross = wages + revenue
  const household = gross + v.spouseTaxableBase
  const labor = revenue * (1 - cn.laborRemunerationPrepayment.percentDeductionRate)
  const taxable = positive(wages + labor - v.annualSocialSecurityPersonal - cn.comprehensiveIncome.basicDeductionAnnual)
  const tier: IncomeTier = gross <= s.lowIncomeMax || taxable <= cn.comprehensiveIncome.brackets[0].max!
    ? 'low' : gross <= s.middleIncomeMax ? 'middle' : gross <= s.highIncomeMax ? 'high' : 'ultra'
  const d = deductions(v, cn)
  const baselineTax = cents(annualTax(taxable, cn) + d.spouseTax)
  const hainan = v.hainanEligible && gross >= s.hainanMinIncome
  const context = { wages, labor, hainan }
  const personal = personalTax(v, cn, d, context)
  const without = (patch: Partial<SmartDiagnosticInput>) => {
    const variant = { ...v, ...patch }
    return cents(personalTax(variant, cn, deductions(variant, cn), context).total - personal.total)
  }
  const effects = {
    housing: without({ housingMode: 'none' }),
    housingAdvantage: v.housingMode === 'both' ? without({ housingMode: d.housing === 'rent' ? 'mortgage' : 'rent' }) : 0,
    children: without({ childrenCount: 0 }), elderly: without({ elderlyMode: 'none' }),
    education: without({ continuingEduMode: 'none' }), medical: without({ medicalOutOfPocket: 0 }),
    charity: without({ charityDonation: 0 }), fund: without({ currentHousingFundRate: s.housingFundMaxRate }),
    annuity: without({ considerEnterpriseAnnuity: false }), health: without({ considerTaxAdvHealth: false }),
    bonus: cents(personalTax(v, { ...cn, annualBonusSeparate: { ...cn.annualBonusSeparate, enabled: false } },
      d, context).total - personal.total),
  }
  const settlement = sideSettlement({ salary: wages, deductions: v.annualSocialSecurityPersonal,
    payments: [{ type: 'labor', amount: revenue, count: 1 }] }, cn)
  const prohibited = !v.hasIndependentBusiness || !revenue
  const vatResult = quarterlyVat(estimatedQuarters(revenue), cn.taxYear, cn, v.transaction ?? 'ordinary_taxable_goods')
  const soleReason = prohibited ? '不适用：严禁把劳动关系伪装成个体户或公司。仅限另有真实独立业务收入。'
    : !vatResult.ok ? vatResult.reason : ''
  const companyReason = soleReason || (tier === 'high' || tier === 'ultra' ? '' : '仅在高收入且具备真实独立经营条件时评估公司。')
  const salesCost = cents(revenue * v.businessCostRate)
  const soleFees = v.annualSoleMaintenance ?? 3600
  const fees = v.annualCompanyMaintenance
  const vat = vatResult.ok ? vatResult.vat : 0
  const surtax = vatResult.ok ? vatResult.surtax : 0
  const car = v.annualBusinessCarExpense
  const office = v.annualBusinessOfficeExpense
  const carCost = v.carStrategy === 'personal' ? 0 : car
  const { lease, leaseTax: carTax } = leaseTax(v, cn)
  const tradingProfit = cents(revenue - salesCost - surtax)
  // Sales exclude VAT, collected from the buyer and remitted. Ordinary costs,
  // household costs and car/office spending occur once in every cash scenario.
  const disposable = household - v.annualSocialSecurityPersonal - salesCost - car - office
    - v.monthlyHousingSpend * 12 - v.medicalOutOfPocket - v.charityDonation
  function plan(id: 'A' | 'B' | 'C' | 'D', name: string, tax: number, payments = 0, maintenance = 0) {
    return { id, name, tax: cents(tax), net: cents(disposable - tax - payments - maintenance),
      payments, maintenance, rate: household ? tax / household : 0 }
  }
  function solePlan() {
    // No lease to one's own sole proprietorship. Deduct documented operating
    // costs only. Use the owner's allowance only if there is no employment.
    const soleProfit = cents(tradingProfit - soleFees - office - (carCost - lease))
    const owner = personalTax(v, cn, d, { wages, hainan, ownerProfit: wages ? undefined : soleProfit })
    const base = wages ? positive(soleProfit) : owner.taxable
    const business = businessTax(base, cn)
    const iit = wages ? cents(Math.min(business.tax, hainan ? base * s.hainanCapRate : Infinity)) : owner.tax
    const tax = (wages ? owner.total : owner.spouseTax) + iit + surtax
    return { taxable: base, relief: cents(business.relief), iit, personal: owner,
      plan: plan('C', '个体户组合', tax, owner.extraPayments, soleFees) }
  }
  function companyPlan() {
    const profit = cents(tradingProfit - fees - office - carCost)
    const mix = optimizeCompany(profit, v, cn, d)
    const noCar = carCost ? optimizeCompany(profit + carCost, v, cn, d) : mix
    const neither = office ? optimizeCompany(profit + carCost + office, v, cn, d) : noCar
    return { ...mix, lease, leaseTax: carTax, carSaving: cents(noCar.tax - mix.tax - carTax),
      officeSaving: cents(neither.tax - noCar.tax),
      plan: plan('D', '公司薪红组合', mix.tax + carTax + surtax, mix.personal.extraPayments, fees) }
  }
  const baseline = plan('A', '未优化假设参照', baselineTax)
  const optimized = plan('B', '个人法定抵扣', personal.total, personal.extraPayments)
  const sole = soleReason ? null : solePlan()
  const company = companyReason ? null : companyPlan()
  const plans = [baseline, optimized, sole?.plan ?? null, company?.plan ?? null]
  // Keep stable A–D identities for old snapshots and programmatic consumers.
  const ranking = plans.map((_, i) => i).sort((i, j) => {
    const a = plans[i], b = plans[j]
    if (!a || !b) return Number(!a) - Number(!b)
    return priority === 'net' ? b.net - a.net : a.tax - b.tax
  })
  const order = priority === 'original' ? plans.map((_, i) => i) : ranking
  const best = plans[ranking[0]]!
  const owner = best.id === 'D' ? company?.personal : best.id === 'C' ? sole?.personal : best.id === 'B' ? personal : null
  const flow = {
    taxChange: cents(best.tax - baseline.tax), netChange: cents(best.net - baseline.net),
    fund: owner ? d.fund : 0, health: owner ? d.health : 0, annuity: owner ? d.annuity : 0,
    pension: owner?.pension ?? 0, pensionSaving: owner?.pensionSaving ?? 0,
    withdrawalTax: owner?.withdrawalTax ?? 0, maintenance: best.maintenance,
    businessExpenses: cents(salesCost + car + office),
  }
  const house = v.companyBuyHousePrice > 0
    ? calculateHouseLifecycle(v, corporateRate(cn, !v.houseStandardCit), cn) : null
  const { family, options: _options, ...fixed } = d
  const allocation = family.allocationFor(personal.deductionA)
  return {
    actual: currentBaseline(v,cn,labor,disposable,optimized.tax,optimized.net),
    gross, household, taxable, tier, baseline, optimized, personal, sole, company, soleReason, companyReason,
    plans, best, flow, priority, order, saving: cents(baseline.tax - best.tax), rateDrop: baseline.rate - best.rate,
    deductions: { ...fixed, allocation }, effects, house, vat, surtax, settlement,
    vatPeriods: vatResult.ok && !prohibited ? vatResult.periods : [],
  }
}

export type SmartAssessment = ReturnType<typeof assessPlans>

export function smartDiagnostic(input: SmartDiagnosticInput, rules: CnRules, priority: Priority = 'original') {
  // Apply the same eligibility to grid vertices, marginal deductions and advice.
  const hainan = resolveRule({ key: 'exp-cn-hainan-15', jurisdiction: 'CN', period: rules.taxYear,
    facts: { eligible: input.hainanEligible }, rules })
  if (hainan.status === 'pending_review') throw new RangeError(hainan.reason)
  const facts = { ...input, hainanEligible: hainan.applicable }
  const active = {
    ...rules,
    annualBonusSeparate: { ...rules.annualBonusSeparate, enabled: annualRule(rules, 'exp-cn-bonus').applicable },
    individualBusiness: { ...rules.individualBusiness, halfReductionFactor:
      annualRule(rules, 'exp-cn-indbiz').applicable ? rules.individualBusiness.halfReductionFactor : 0 },
  }
  annualRule(rules, 'exp-cn-slpe')
  const result = assessPlans(facts, active, priority)
  return { ...result, hainan, notices: ruleNotices(rules), playbook: buildPlaybook(facts, active, result) }
}
