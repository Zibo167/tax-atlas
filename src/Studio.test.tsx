import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Studio from './Studio'
import { DataProvider, sources, useData } from './data'
import { baseline, library } from './studioModel'

const draft = {
  cn: { 'annualBonusSeparate.enabled': false },
  us: { 'federal.standardDeduction.single': 19123 },
  entries: [{ ...library[0], title: '本地词条示例' }],
}

function Readback() {
  const { cn, us, entries, storageError } = useData()
  return <output>{storageError ?? [
    cn.annualBonusSeparate.enabled, us.federal.standardDeduction.single, entries[0].title,
    cn.annualBonusSeparate.effectiveTo, cn.smartPlanning.hainanEffectiveTo, cn.smartPlanning.taxAdvHealthInsuranceAnnualCap,
    cn.propertyAndInvestment.secondHandHousing.vatLevyRate, cn.propertyAndInvestment.secondHandHousing.vatLegacyLevyRate,
  ].join('/')}</output>
}

function render(query: string, data: unknown = draft) {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(data) })
  return renderToStaticMarkup(<MemoryRouter initialEntries={['/studio?' + query]}>
    <DataProvider><Readback /><Studio /></DataProvider>
  </MemoryRouter>)
}

afterEach(() => vi.unstubAllGlobals())

describe('Policy Studio · routes and storage', () => {
  it('links to current coverage including tables added in local chapters', () => {
    const html = render('tab=rules')
    expect(html).toContain('98 篇词条')
    expect(html).toMatch(/href="\/library\?mode=tables"[^>]*>71 张速查表/)
    expect(html).toContain('67 条官方来源')
    expect(html).toContain('11 个计算器')
    const added = { ...library[0], id: 'local-chapter' }
    const edited = render('tab=expiry', { ...draft, entries: [added] })
    expect(edited).toContain('99 篇词条')
    expect(edited).toContain('72 张速查表')
  })

  it('restores both regions and custom library entries for all consumers', () => {
    const html = render('tab=rules')
    expect(html).toContain('false/19123/本地词条示例')
    expect(html).toContain('aria-checked="false"')
    expect(render('tab=rules&region=us')).toContain('value="19123"')
    expect(render('tab=knowledge')).toContain('value="本地词条示例"')
  })

  it('keeps saved expiry edits attached to their policies across the Hainan insertion', () => {
    const saved = { ...draft, cn: { 'expiringPolicies.0.effectiveTo': '2029-12-31' } }
    expect(render('tab=rules', saved)).toContain('2029-12-31/2027-12-31/2400')
    const current = {
      ...saved,
      cnPolicyIds: baseline.cn.expiringPolicies.map(p => p.id),
      cn: { ...saved.cn, 'smartPlanning.taxAdvHealthInsuranceAnnualCap': 3600 },
    }
    expect(render('tab=rules', current)).toContain('2027-12-31/2029-12-31/3600')
    expect(render('tab=expiry', current)).toContain('2029-12-31')
  })

  it('migrates historical housing rate edits once and keeps new 2026 edits on the current rate', () => {
    const key = 'propertyAndInvestment.secondHandHousing.vatLevyRate'
    const saved = { ...draft, cn: { ...draft.cn, [key]: 0.06, [key + '2026']: 0.04 } }
    const migrated = render('tab=rules', saved)
    expect(migrated).toContain('/0.04/0.06')
    expect(migrated).toContain('false/19123/本地词条示例')
    expect(render('tab=rules', { ...draft, cn: { [key]: 0.06 } })).toContain('/0.03/0.06')
    expect(render('tab=rules', { ...draft, cnRulesVersion: baseline.cn.version, cn: { [key]: 0.04 } }))
      .toContain('/0.04/0.05')
  })

  it('renders dates and sources from the datasets, with the documented Issue destination', () => {
    const expiry = render('tab=expiry')
    for (const rules of Object.values(baseline)) {
      for (const policy of rules.expiringPolicies) expect(expiry).toContain(policy.effectiveTo)
    }
    const links = render('tab=sources')
    for (const source of sources) expect(links).toContain(source.url.replaceAll('&', '&amp;'))
    expect(render('tab=knowledge&new=1')).toContain('https://github.com/Zibo167/tax-atlas/issues/new?')
  })

  it('rejects corrupted, duplicated and malformed nested drafts before rendering', () => {
    for (const payload of [
      { ...draft, cn: { 'annualBonusSeparate.enabled': 'false' } },
      { ...draft, us: { 'states.WA.ltcgBaseRate': { rate: 0 } } },
      { ...draft, cn: { 'annualBonusSeparate.monthlyBrackets.0.max': -1 } },
      { ...draft, entries: [...draft.entries, ...draft.entries] },
      { ...draft, entries: [{ ...draft.entries[0], journalEntries: [{ scenario: '测试', lines: [{}] }] }] },
    ]) {
      const html = render('tab=rules', payload)
      expect(html).toContain('无法读取本地草稿')
      expect(html).toContain('aria-checked="true"')
    }
  })
})
