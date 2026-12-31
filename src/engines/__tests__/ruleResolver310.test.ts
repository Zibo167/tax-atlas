import { describe, expect, it } from 'vitest'
import { activeRules, baseline } from '../../studioModel'
import { smartPresets } from '../../planners/smartPresets'
import { formatSmartReportMarkdown } from '../../planners/smartReport'
import { ownerReport } from '../../planners/ownerReport'
import { cnRule, draftLabel, radarPolicies, resolveRule } from '../ruleResolver'
import { bonusTax, businessTax, corporateTax, equityIncentive, salaryBonus } from '../cnTaxEngine'
import { smartDiagnostic } from '../cnSmartDiagnosticEngine'
import { calculateOwner, ownerExample } from '../cnOwnerCompanyEngine'
import { ordinarySale, vatForPeriod } from '../cnVat'

const cn = baseline.cn
const salary = { total: 320000, bonus: 80000, insurance: 30000, special: 0, pension: 0, other: 0 }
const talent = { ...smartPresets[1].input, annualSalary: 1000000 - smartPresets[1].input.annualBonus, hainanEligible: true }
function change(key: string, to = '2025-12-31') {
  const index = cn.expiringPolicies.findIndex(row => row.id === key)
  return activeRules('cn', { ['expiringPolicies.' + index + '.effectiveTo']: to })
}
const cases = [
  ['exp-cn-bonus', 2023, 'cn-2023-30'],
  ['exp-cn-indbiz', 2023, 'cn-2023-12'],
  ['exp-cn-slpe', 2023, 'cn-2023-12'],
  ['exp-cn-equity', 2023, 'cn-2023-25'],
  ['exp-cn-hainan-15', 2025, 'cn-caishui-2025-4'],
] as const

describe.each(cases)('T-01 · %s', (key, start, source) => {
  it.each([
    [(start - 1) + '-12-31', 'published_not_yet_effective'], [start + '-01-01', 'verified_active'],
    ['2026-07-01', 'verified_active'], ['2027-12-31', 'verified_active'], ['2028-01-01', 'expired'],
  ])('%s → %s', (day, status) => {
    expect(cnRule(cn, key, day)).toMatchObject({ status, sourceIds: [source],
      effectiveFrom: start + '-01-01', effectiveTo: '2027-12-31' })
  })
  it('clips extensions and separates a short draft from published dates', () => {
    const longer = change(key, '2031-12-31')
    expect(cnRule(longer, key, 2028).status).toBe('expired')
    expect(radarPolicies(longer).find(p => p.id === key)?.effectiveTo).toBe('2027-12-31')
    const shorter = change(key)
    expect(cnRule(shorter, key, '2025-12-31').applicable).toBe(true)
    expect(cnRule(shorter, key, '2026-01-01')).toMatchObject({ status: 'expired', applicable: false, officialTo: '2027-12-31' })
    expect(cnRule({ ...shorter, simulationMode: 'assume_extension' }, key)).toMatchObject({ status: 'draft_assumption', applicable: true })
  })
  it('pauses incomplete periods, unknown eligibility, missing evidence and transitions', () => {
    expect(cnRule(change(key, '2026-06-30'), key).status).toBe('pending_review')
    expect(cnRule(cn, key, { from: '2025-03-01', to: '2026-01-31' }).status).toBe('pending_review')
    const request = { key, rules: cn, jurisdiction: 'CN', period: 2026, mode: 'assume_extension' } as const
    for (const facts of [{ eligible: null }, { transition: true }, { evidence: false }])
      expect(resolveRule({ ...request, facts }).status).toBe('pending_review')
    expect(resolveRule({ ...request, facts: { eligible: false } }).status).toBe('not_applicable')
    expect(resolveRule({ ...request, jurisdiction: 'US' }).status).toBe('not_applicable')
    expect(cnRule({ ...cn, sourceIds: [] }, key).status).toBe('pending_review')
  })
})

it('T-01 年终奖停止拆分和曲线', () => {
  expect(salaryBonus(salary, cn).optimal.tax).toBe(20270)
  const rules = change('exp-cn-bonus')
  expect(() => bonusTax(36000, rules)).toThrow(/合并/)
  const result = salaryBonus(salary, rules)
  expect(result.optimal.tax).toBe(29080)
  expect(result.current).toEqual(result.combined)
  expect(result.curve).toEqual([])
  expect(smartDiagnostic(talent, rules).playbook.some(s => s.id === 'bonus')).toBe(false)
  expect(salaryBonus(salary, { ...rules, simulationMode: 'assume_extension' }).optimal.tax).toBe(20270)
  expect(() => salaryBonus(salary, change('exp-cn-bonus', '2026-04-01'))).toThrow(/分期/)
})

it('T-01 个体户停止减半', () => {
  expect(businessTax(1000000, cn).tax).toBe(142250)
  expect(businessTax(1000000, change('exp-cn-indbiz'))).toMatchObject({ relief: 0, tax: 284500 })
})

it('T-01 小微标准税率情景、同期附加与四方案暂停', () => {
  expect(corporateTax(1000000, cn).tax).toBe(50000)
  const rules = change('exp-cn-slpe')
  expect(corporateTax(1000000, rules)).toMatchObject({ tax: 250000, note: expect.stringContaining('其他优惠另核') })
  expect(vatForPeriod({ ...ordinarySale, frequency: 'quarterly', year: 2026, index: 1, sales: 300000 }, rules))
    .toMatchObject({ vat: 3000, surtax: 210 })
  const report = smartDiagnostic(smartPresets[4].input, rules)
  expect(report.company?.citRate).toBe(.25)
  expect(report.house?.citRate).toBe(.25)
  const result = calculateOwner(ownerExample, rules)
  expect(result).toMatchObject({ ranking: [] })
  expect(() => corporateTax(1000000, change('exp-cn-slpe', '2026-11-30'))).toThrow(/分期/)
})

it('T-01 股权激励暂停单独计税', () => {
  expect(equityIncentive(300000, 100000, cn).separate).toBe(50560)
  expect(equityIncentive(300000, 100000, change('exp-cn-equity'))).toMatchObject({ separate: 68080, saving: 0 })
})

it('T-01 海南 B 方案、排名、建议与导出同步', () => {
  const rules = change('exp-cn-hainan-15')
  const before = smartDiagnostic(talent, cn)
  const after = smartDiagnostic(talent, rules)
  expect(before.optimized.tax).toBe(117570)
  expect(after.optimized.tax).toBe(159150)
  expect(after.best).toEqual(smartDiagnostic({ ...talent, hainanEligible: false }, cn).best)
  expect(after.playbook.some(item => item.id === 'hainan')).toBe(false)
  expect(formatSmartReportMarkdown(talent, after, rules, true)).toContain('不计海南人才减免')
  const simulated = { ...rules, simulationMode: 'assume_extension' as const }
  const report = smartDiagnostic(talent, simulated)
  expect(report.optimized.tax).toBe(117570)
  expect(formatSmartReportMarkdown(talent, report, simulated)).toContain(draftLabel)
  const owner = calculateOwner(ownerExample, simulated)
  if (owner.status !== 'ready') throw new Error('缺少报告')
  expect(owner.ranking.length).toBeGreaterThan(0)
  expect(ownerReport(ownerExample, owner, simulated, true).markdown).toContain(draftLabel)
})
