import { describe, expect, it } from 'vitest'
import { activeRules, baseline } from '../../studioModel'
import { compareEntities, entityCurve, entityVat, housingRental } from '../cnTaxEngine'
import { estimatedQuarters, ordinarySale, quarterlyVat, vatForPeriod } from '../cnVat'
import { smartDiagnostic } from '../cnSmartDiagnosticEngine'
import { smartPresets } from '../../planners/smartPresets'
import { businessVatSummary, formatSmartReportMarkdown } from '../../planners/smartReport'
import { assessCompliance } from '../complianceEngine'
import { buildComplianceMarkdown } from '../../complianceReport'
import { assessResidency } from '../crossBorderWizard'
import { investmentTax } from '../usTaxEngine'

const { cn, us } = baseline
const q1 = { ...ordinarySale, year: 2026, frequency: 'quarterly', index: 1 } as const
const annual = { revenue: 1_200_000, salary: 0, costRate: 0.1, soleFees: 3000, companyFees: 12_000, peakShare: 0.25 }

describe('02-cases · 小规模纳税人，人民币不含税销售额，仅普票，符合减征，无其他增值税优惠', () => {
  it('T01 · 2025-12 与 2026-01 同为 100000.00，分别免征、全额计 1000.00', () => {
    const month = { ...ordinarySale, frequency: 'monthly', sales: 100_000 } as const
    expect(vatForPeriod({ ...month, year: 2025, index: 12 }, cn)).toMatchObject({ taxable: false, vatFen: 0 })
    expect(vatForPeriod({ ...month, year: 2026, index: 1 }, cn)).toMatchObject({ taxable: true, vatFen: 100_000 })
    expect(vatForPeriod({ ...month, year: 2026, index: 1, sales: 99_999.99 }, cn)).toMatchObject({ vatFen: 0 })
    expect(housingRental(100_000, 0, { ...cn, taxYear: 2025 }, 12).vat).toBe(0)
    expect(housingRental(100_000, 0, cn, 1).vat).toBe(1500)
  })

  it.each([
    ['T02', 299_999, 0], ['T02', 299_999.99, 0], ['T03', 300_000, 300_000],
    ['T04', 300_000.01, 300_000], ['T04', 300_001, 300_001],
  ] as const)('%s · 2026-Q1 销售额 %s 元，代收 %s 分', (_, sales, vatFen) => {
    expect(vatForPeriod({ ...q1, sales }, cn)).toMatchObject({ ok: true, vatFen, taxable: vatFen > 0 })
  })

  it('T03 · 默认 2026 四季各 3000，年度代收 12000，教育附加免征，附加 420，净到手 931428.50', () => {
    const result = compareEntities(annual, cn)
    expect(result.periods.map(p => p.sales)).toEqual([300_000, 300_000, 300_000, 300_000])
    expect(result.periods.map(p => p.vat)).toEqual([3000, 3000, 3000, 3000])
    expect(result).toMatchObject({ vat: 12_000, surtax: 420, sole: { net: 931_428.50 } })
    expect(entityCurve(annual, cn).curve.find(p => p.revenue === annual.revenue)?.sole).toBe(result.sole.net)
    expect(compareEntities({ ...annual, year: 2025 }, cn)).toMatchObject({ vat: 0, surtax: 0, sole: { net: 931_775 } })
    expect(compareEntities({ ...annual, revenue: 1_199_999.96 }, cn).vat).toBe(0)
    expect(compareEntities({ ...annual, revenue: 1_199_999.99 }, cn).vat).toBe(9000)
    expect(compareEntities({ ...annual, revenue: 1_200_004 }, cn)).toMatchObject({ vat: 12_000.04, surtax: 720 })
  })

  it('T03 · 智能评估、打印明细与 Markdown 共用分季代收、附加和净现金', () => {
    const input = { ...smartPresets[2].input, hasIndependentBusiness: true, sideBusinessIncome: annual.revenue }
    const report = smartDiagnostic(input, cn)
    expect(report).toMatchObject({ vat: 12_000, surtax: 420 })
    const sole = report.sole!
    expect(sole.plan.tax).toBeCloseTo(sole.personal.total + sole.iit + report.surtax, 2)
    const company = report.company!
    expect(company.plan.tax).toBeCloseTo(company.tax + company.leaseTax + report.surtax, 2)
    const md = formatSmartReportMarkdown(input, report, cn)
    expect(md).toContain(businessVatSummary(report, cn))
    expect(md).toContain('全年代收增值税 ¥12,000，附加税费 ¥420')
    expect(md).toContain(cn.smallScaleVat.transitionUrl)
    expect(md).toContain(cn.smallScaleVat.vatLawUrl)
    const revised = { ...input, sideBusinessIncome: 1_100_000 }
    const next = formatSmartReportMarkdown(revised, smartDiagnostic(revised, cn), cn)
    expect(next).toContain('全年代收增值税 ¥0，附加税费 ¥0')
    expect(next).not.toContain('全年代收增值税 ¥12,000')
  })

  it('T03 · 合规预判及导出按所属期切换历史、现行与待核提示', () => {
    for (const [assessmentDate, id, phrase, url] of [
      ['2025-12-31', 'cn-vat-30-old', '含本数免征', cn.smallScaleVat.historical.quarterlyUrl],
      ['2026-01-01', 'cn-vat-30', '达到则全额计税', cn.smallScaleVat.transitionUrl],
      ['2027-12-31', 'cn-vat-30', '转让土地使用权除外', cn.smallScaleVat.vatLawUrl],
      ['2028-01-01', 'cn-vat-30-future', '待核实', cn.smallScaleVat.transitionUrl],
    ]) {
      const scan = assessCompliance({ identity: 'cn-small-llc', jurisdiction: 'CN-MAINLAND',
        assessmentDate, taxYear: Number(assessmentDate.slice(0, 4)), scenarios: ['cn-vat-30'] })
      expect(scan.findings.filter(r => r.id.startsWith('cn-vat-30')).map(r => r.id)).toEqual([id])
      const md = buildComplianceMarkdown(scan)
      expect(md).toContain(phrase)
      expect(md).toContain(url)
    }
  })

  it('T05 · 600000 × 50%，其余均分，仅最高季计 3000', () => {
    const result = compareEntities({ ...annual, revenue: 600_000, peakShare: 0.5 }, cn)
    expect(result.periods.map(p => p.sales)).toEqual([300_000, 100_000, 100_000, 100_000])
    expect(result.periods.filter(p => p.taxable)).toHaveLength(1)
    expect(result.vat).toBe(3000)
    expect(estimatedQuarters(600_000.01, 0.5)).toEqual([300_000.01, 100_000, 100_000, 100_000])
    const rounded = quarterlyVat([300_000.50, 300_000.50, 0, 0], 2026, cn, 'ordinary_taxable_goods')
    expect(rounded).toMatchObject({ ok: true, vat: 6000.02 })
  })

  it('T03 · 旧草稿的到期日和月度参数可用，全年缺少任何季度依据即暂停测算', () => {
    const expiry = 'expiringPolicies.' + cn.expiringPolicies.findIndex(p => p.id === 'exp-cn-smallvat') + '.effectiveTo'
    const legacy = activeRules('cn', { [expiry]: '2025-12-31', 'smallScaleVat.monthlyExemptionSales': 90_000 })
    const month = { ...q1, frequency: 'monthly', index: 12, year: 2025, sales: 100_000 } as const
    expect(vatForPeriod(month, legacy)).toMatchObject({ ok: true, vat: 1000 })
    expect(entityVat(annual, legacy).ok).toBe(false)
    const shortened = activeRules('cn', { [expiry]: '2026-09-30' })
    expect(vatForPeriod({ ...q1, index: 3, sales: 300_000 }, shortened)).toMatchObject({ vat: 3000 })
    expect(entityVat(annual, shortened).ok).toBe(false)
    expect(smartDiagnostic(smartPresets[2].input, shortened).soleReason).toContain('复核')
  })

  it.each(['real_estate_rental', 'real_estate_sale', 'land_use_transfer', 'other'] as const)(
    'T06 · 2026-Q1 350000，%s 排除普通交易减征并阻断经营方案及导出', transaction => {
      const assessment = vatForPeriod({ ...q1, sales: 350_000, transaction, eligibleForReducedRate: null }, cn)
      expect(assessment).toMatchObject({ ok: false, reason: expect.stringContaining('超出本工具范围') })
      expect(assessment).not.toHaveProperty('vat')
      expect(entityVat({ ...annual, transaction }, cn).ok).toBe(false)
      const input = { ...smartPresets[2].input, transaction, hasIndependentBusiness: true, sideBusinessIncome: 1_400_000 }
      const report = smartDiagnostic(input, cn)
      expect(report.plans.slice(2)).toEqual([null, null])
      const md = formatSmartReportMarkdown(input, report, cn)
      expect(md).toContain('超出本工具范围')
      expect(md).not.toContain('全年代收增值税')
    })

  it('T06 · 税期、主体、发票、计税金额及资格异常不推定减征，本地延期不续法定优惠', () => {
    for (const patch of [{ year: 2022 }, { year: 2028 }, { year: NaN }, { index: 5 }, { sales: -1 },
      { taxpayer: 'general' }, { invoice: 'special' }, { amountType: 'including_vat' },
      { eligibleForReducedRate: null }, { eligibleForReducedRate: false }, { otherRelief: true }] as const) {
      expect(vatForPeriod({ ...q1, sales: 350_000, ...patch }, cn).ok).toBe(false)
    }
    const draft = activeRules('cn', { 'smallScaleVat.quarterlyExemptionSales': 350_000,
      'smallScaleVat.reducedRate': 0.02, 'expiringPolicies.3.effectiveTo': '2029-12-31' })
    expect(vatForPeriod({ ...q1, sales: 350_000 }, draft)).toMatchObject({ vat: 7000 })
    expect(vatForPeriod({ ...q1, year: 2028, sales: 350_000 }, draft).ok).toBe(false)
    expect(vatForPeriod({ ...q1, sales: 350_000 }, cn)).toMatchObject({ vat: 3500 })
  })
})

it('T08 · 中美国内法初判同时触发、加权 185 天，解除后更新', () => {
  const input = { chinaDays: 190, chinaDomicile: false, usDays: 120, usPrior: 150, usPrior2: 90,
    f1Exempt: false, ukDays: 45, ukArriver: false }
  expect(assessResidency(input)).toMatchObject({ chinaResident: true, usResident: true, sptDays: 185, reviewRequired: true })
  expect(assessResidency({ ...input, usDays: 30 }).reviewRequired).toBe(false)
  expect(assessResidency({ ...input, chinaDays: 182 }).reviewRequired).toBe(false)
  expect(assessResidency({ ...input, f1Exempt: true }).reviewRequired).toBe(false)
})

it('T12 · 2026 单身 60000 + 10000，扣除 16100，应税 43900，分档 5550 / 4450，联邦长期利得税 667.50', () => {
  expect(us.taxYear).toBe(2026)
  expect(us.federal.standardDeduction.single).toBe(16_100)
  const { federal } = investmentTax(us, { status: 'single', income: 60_000, shortGain: 0, longGain: 10_000,
    ordinaryDividends: 0, qualifiedDividends: 0, hsaAddback: 0, magiAdjustment: 0 })
  expect(federal.ordinaryTaxable).toBe(43_900)
  expect(federal.stack.map(b => [b.rate, b.amount])).toEqual([[0, 5550], [0.15, 4450], [0.2, 0]])
  expect(federal.ltcgTax).toBe(667.50)
})
