import type { SmartDiagnosticInput } from '../engines/cnSmartDiagnosticEngine'

const initial: SmartDiagnosticInput = {
  annualSalary: 0, annualBonus: 0, sideBusinessIncome: 0, hasIndependentBusiness: false,
  annualSocialSecurityPersonal: 0, currentHousingFundRate: 0.08, hainanEligible: false,
  housingMode: 'none', cityTier: 'tier1', monthlyHousingSpend: 0, childrenCount: 0, infantsCount: 0,
  elderlyMode: 'none', continuingEduMode: 'none', medicalOutOfPocket: 0, charityDonation: 0,
  spouseTaxableBase: 0, considerPersonalPension: true, considerTaxAdvHealth: true,
  considerEnterpriseAnnuity: false, businessCostRate: 0, annualCompanyMaintenance: 6000,
  annualSoleMaintenance: 3600, annualBusinessCarExpense: 0, carStrategy: 'personal',
  annualBusinessOfficeExpense: 0, companyBuyHousePrice: 0, houseHoldingYears: 5,
  houseAppreciationRate: 0.2, onlyResidence: true,
}

function preset(label: string, patch: Partial<SmartDiagnosticInput>) {
  return { label, input: { ...initial, ...patch } }
}

export const smartPresets = [
  preset('职场新人 · 12万租房', {
    annualSalary: 108_000, annualBonus: 12_000, annualSocialSecurityPersonal: 24_000,
    currentHousingFundRate: 0.05, housingMode: 'rent', monthlyHousingSpend: 2800,
    continuingEduMode: 'degree', considerEnterpriseAnnuity: true,
  }),
  preset('双薪中产 · 32万有房贷有娃', {
    annualSalary: 240_000, annualBonus: 80_000, annualSocialSecurityPersonal: 30_000,
    spouseTaxableBase: 150_000, childrenCount: 1, elderlyMode: 'onlyChild',
    housingMode: 'mortgage', monthlyHousingSpend: 5200, considerEnterpriseAnnuity: true,
  }),
  preset('主业+独立副业 · 20万+35万', {
    annualSalary: 200_000, annualSocialSecurityPersonal: 24_000, sideBusinessIncome: 350_000,
    hasIndependentBusiness: true, businessCostRate: 0.15,
  }),
  preset('高薪顾问/老板 · 80万配车办公', {
    sideBusinessIncome: 800_000, hasIndependentBusiness: true, annualBusinessCarExpense: 60_000,
    annualBusinessOfficeExpense: 72_000, carStrategy: 'companyCar', housingMode: 'mortgage',
    monthlyHousingSpend: 7500, childrenCount: 1,
  }),
  preset('超高收入 · 180万+测公司买房', {
    sideBusinessIncome: 1_800_000, hasIndependentBusiness: true, annualBusinessCarExpense: 100_000,
    annualBusinessOfficeExpense: 120_000, carStrategy: 'companyCar', companyBuyHousePrice: 5_000_000,
  }),
]
