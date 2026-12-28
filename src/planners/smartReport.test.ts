import { expect, it } from 'vitest'
import { smartDiagnostic } from '../engines/cnSmartDiagnosticEngine'
import { baseline } from '../studioModel'
import { smartPresets } from './smartPresets'
import { fmt, formatSmartReportMarkdown, scenarioSummary } from './smartReport'

const rules = baseline.cn

it.each(smartPresets)('exports the four annual plans, including unavailable ones, for $label', ({ input }) => {
  const report = smartDiagnostic(input, rules)
  const text = formatSmartReportMarkdown(input, report, rules)
  expect(text).toBe(formatSmartReportMarkdown(input, report, rules))
  expect(text).toContain('CN-2026.2')
  expect(text).toContain(scenarioSummary(input))
  expect(text).toContain('预计节税 ' + fmt(report.saving))
  const rows = text.split('\n').filter(line => /^\| [ABCD] ·/.test(line))
  expect(rows).toHaveLength(4)
  report.plans.forEach((plan, i) => {
    expect(rows[i].startsWith('| ' + 'ABCD'[i] + ' · ')).toBe(true)
    if (plan) {
      expect(rows[i]).toContain(plan.name + ' | ' + fmt(plan.tax))
      expect(rows[i]).toContain('| ' + fmt(plan.net) + ' |')
    } else expect(rows[i]).toContain('不适用')
  })
  for (const item of report.playbook) {
    expect(text).toContain(item.condition)
    expect(text).toContain(item.citation)
    if (item.risk === 'redline') expect(text.split('## 合规红线')[1]).toContain(item.title)
  }
  expect(text).toContain('免责声明')
  expect(text).not.toMatch(/NaN|undefined|Infinity|快照|annualSalary/)
})

it('summarizes a scenario without raw income, household details or saved assumptions', () => {
  const input = { ...smartPresets[1].input, spouseTaxableBase: 256789, annualSalary: 451234 }
  expect(scenarioSummary(input)).toBe('家庭合并测算 · 工资薪金 · 首套房贷')
  const report = smartDiagnostic(input, rules)
  const text = formatSmartReportMarkdown(input, report, rules, true)
  expect(text).toContain('CN-2026.2（本地草稿）')
  expect(text).not.toContain('256,789')
  expect(text).toContain('可支配现金')
  expect(text).not.toContain('持有与退出压力测试')
})

it('keeps the car ledger and actual holding period separate from annual results', () => {
  const input = { ...smartPresets[4].input, houseHoldingYears: 3 }
  const report = smartDiagnostic(input, rules)
  const text = formatSmartReportMarkdown(input, report, rules)
  expect(text).toContain('3 年持有与退出压力测试')
  expect(text).toContain('公司购房税费 ' + fmt(report.house!.company.total))
  expect(text).toContain('车租个税 ' + fmt(report.company!.leaseTax))
  expect(text).toContain(rules.propertyAndInvestment.secondHandHousing.vat2026Url)
  expect(text).toContain(rules.smartPlanning.companyPurchaseRedlineDoc)
})
