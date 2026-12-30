import { describe, expect, it } from 'vitest'
import {
  activeRules, baseline, cleanEntryDraft, daysLeft, isFraction, library, mergeEntries, parameters, parseEntries, sources,
  toMarkdown, withParameter,
} from './studioModel'

describe('Policy Studio · rule drafts', () => {
  it('applies only edited leaves and restores the baseline without drift', () => {
    expect(activeRules('cn', {})).toEqual(baseline.cn)
    expect(activeRules('us', {})).toEqual(baseline.us)
    const field = 'annualBonusSeparate.enabled'
    const patch = withParameter('cn', {}, field, false)
    expect(activeRules('cn', patch).annualBonusSeparate.enabled).toBe(false)
    expect(baseline.cn.annualBonusSeparate.enabled).toBe(true)
    expect(withParameter('cn', patch, field, baseline.cn.annualBonusSeparate.enabled)).toEqual({})
  })

  it('keeps adjacent brackets, quick deductions and bonus cliffs consistent', () => {
    const changed = activeRules('cn', { 'annualBonusSeparate.monthlyBrackets.0.max': 3456 })
    const { monthlyBrackets, cliffThresholds } = changed.annualBonusSeparate
    expect(cliffThresholds[0]).toBe(3456 * 12)
    expect(monthlyBrackets[1].min).toBe(3456)
    expect(monthlyBrackets[1].quickDeduction).toBeCloseTo(3456 * (monthlyBrackets[1].rate - monthlyBrackets[0].rate))
    const us = activeRules('us', { 'federal.ltcgBrackets.mfj.0.max': 104321, 'states.WA.ltcgStandardDeduction': 254321 })
    expect(us.federal.ltcgBrackets.mfj[1].min).toBe(104321)
    expect(us.states.WA.ltcgStandardDeduction).toBe(254321)
    expect(us.federal.ltcgBrackets.single).toEqual(baseline.us.federal.ltcgBrackets.single)
  })

  it('rejects invalid edits, derived fields and unknown paths', () => {
    expect(() => activeRules('cn', { 'comprehensiveIncome.brackets.1.max': 2 })).toThrow()
    expect(() => activeRules('cn', { 'smallScaleVat.reducedRate': 1.5 })).toThrow()
    expect(() => activeRules('us', { 'federal.standardDeduction.hoh': -10 })).toThrow()
    expect(() => activeRules('us', { 'states.CA.brackets.single.1.min': 0 })).toThrow()
    expect(() => activeRules('us', { '__proto__.foo': 'bar' })).toThrow()
    expect(parameters(baseline.cn)).not.toHaveProperty('smallScaleVat.transitionUrl')
  })

  it('exposes a positive dollar interval for NY recapture', () => {
    const path = 'states.NY.recapturePhaseInBand'
    expect(parameters(baseline.us)[path]).toBe(50_000)
    expect(isFraction(path)).toBe(false)
    expect(activeRules('us', { [path]: 25_000 }).states.NY.recapturePhaseInBand).toBe(25_000)
    expect(() => activeRules('us', { [path]: 0 })).toThrow(/回补过渡区间/)
  })

  it('distinguishes editable equity and AMT rates from dollar thresholds', () => {
    const fields = parameters(baseline.us)
    for (const key of ['amt.rate26', 'amt.rate28', 'amt.phaseoutRate', 'equityComp.rsuSupplementalRate',
      'equityComp.rsuSupplementalHighRate', 'equityComp.additionalMedicareRate', 'equityComp.esppMaxDiscountRate']) {
      const path = 'federal.' + key
      expect(fields[path]).toBeGreaterThan(0)
      expect(isFraction(path)).toBe(true)
      expect(() => activeRules('us', { [path]: 1.01 })).toThrow(/比例/)
    }
    const { amt, equityComp } = activeRules('us', {
      'federal.amt.rate28Threshold': 300_000,
      'federal.amt.phaseoutThreshold.mfj': 900_000,
      'federal.equityComp.additionalMedicareThreshold.hoh': 220_000,
    }).federal
    expect(amt.rate28Threshold).toBe(300_000)
    expect(amt.phaseoutThreshold.mfj).toBe(900_000)
    expect(equityComp.additionalMedicareThreshold.hoh).toBe(220_000)
  })

  it('keeps the housing VAT compatibility field in sync with the editable current rate', () => {
    const path = 'propertyAndInvestment.secondHandHousing.'
    const fields = parameters(baseline.cn)
    expect(fields[path + 'vatLevyRate']).toBe(0.03)
    expect(fields[path + 'vatLegacyLevyRate']).toBe(0.05)
    expect(fields[path + 'vatLevyRate2026']).toBeUndefined()
    const draft = activeRules('cn', { [path + 'vatLevyRate']: 0.02 })
    expect(draft.propertyAndInvestment.secondHandHousing.vatLevyRate2026).toBe(0.02)
  })

  it('exposes smart planning inputs for local editing, export and reset', () => {
    const fields = parameters(baseline.cn)
    for (const [key, value] of Object.entries(baseline.cn.smartPlanning)) {
      if (typeof value === 'number') expect(fields['smartPlanning.' + key]).toBe(value)
    }
    expect(fields['smartPlanning.hainanEffectiveTo']).toBeUndefined()
    expect(fields['smartPlanning.companyPurchaseRedlineDoc']).toBeUndefined()
    const field = 'smartPlanning.taxAdvHealthInsuranceAnnualCap'
    const patch = withParameter('cn', {}, field, 3600)
    const exported = JSON.parse(JSON.stringify(activeRules('cn', patch)))
    expect(exported.smartPlanning.taxAdvHealthInsuranceAnnualCap).toBe(3600)
    expect(baseline.cn.smartPlanning.taxAdvHealthInsuranceAnnualCap).toBe(2400)
    expect(withParameter('cn', patch, field, 2400)).toEqual({})
    const revised = activeRules('cn', { 'smartPlanning.landValueTaxBrackets.2.max': 2.5 })
    expect(revised.smartPlanning.landValueTaxBrackets[3].min).toBe(2.5)
  })

  it.each(['enterpriseAnnuityIndividualRateCap', 'charityDeductionIncomeRatio', 'companyHousePropertyTaxDiscount'])(
    'formats and validates %s as a fraction', key => {
      const path = 'smartPlanning.' + key
      expect(isFraction(path)).toBe(true)
      expect(() => activeRules('cn', { [path]: 1.01 })).toThrow(/比例/)
    },
  )

  it('checks smart planning time periods and bracket ordering', () => {
    expect(() => activeRules('cn', { 'smartPlanning.companyCarDepreciationYears': 0 })).toThrow()
    expect(() => activeRules('cn', { 'smartPlanning.companyHouseDepreciationYears': 2.5 })).toThrow()
    expect(() => activeRules('cn', { 'smartPlanning.middleIncomeMax': 100_000 })).toThrow()
    expect(() => activeRules('cn', { 'smartPlanning.housingFundMinRate': 0.14 })).toThrow()
    expect(() => activeRules('cn', { 'smartPlanning.personalHouseMinDeedRate': 0.03 })).toThrow()
    expect(() => activeRules('cn', { 'smartPlanning.landValueTaxBrackets.1.rate': 0.2 })).toThrow()
  })

  it('synchronizes expiry dates, counting local calendar days across year boundaries', () => {
    const policies = baseline.cn.expiringPolicies
    expect(policies).toHaveLength(6)
    const datePath = (id: string) => 'expiringPolicies.' + policies.findIndex(policy => policy.id === id) + '.effectiveTo'
    const changed = activeRules('cn', {
      [datePath('exp-cn-hainan-15')]: '2029-12-31',
      [datePath('exp-cn-bonus')]: '2028-02-29',
    })
    expect(changed.smartPlanning.hainanEffectiveTo).toBe('2029-12-31')
    expect(changed.annualBonusSeparate.effectiveTo).toBe('2028-02-29')
    expect(() => activeRules('cn', { [datePath('exp-cn-hainan-15')]: '2026-02-29' })).toThrow()
    const now = new Date(2026, 11, 31, 23, 59)
    expect(daysLeft('2026-12-31', now)).toBe(0)
    expect(daysLeft('2027-01-01', now)).toBe(1)
    expect(daysLeft('2026-12-30', now)).toBe(-1)
  })
})

describe('Policy Studio · batch knowledge updates', () => {
  it('round trips all encyclopedia chapters and their source references in JSON and Markdown', () => {
    expect(library).toHaveLength(98)
    expect(new Set(library.map(e => e.id)).size).toBe(library.length)
    expect(library.every(e => e.chapter && e.subChapter && e.sourceIds.length)).toBe(true)
    expect(sources.filter(s=>!['cn-cit-law','cn-cit-regulations','cn-sta-2009-3','cn-sta-2018-61','cn-hpf-2019','cn-hpf-2026'].includes(s.id))).toHaveLength(88)
    expect(sources).toHaveLength(94)
    expect(new Set(sources.map(source => source.id)).size).toBe(sources.length)
    expect(library.filter(e => e.rateTable)).toHaveLength(71)
    expect(library.flatMap(e => [...e.nuancesAndPitfalls, ...e.complianceRedlines ?? []])).toHaveLength(218)
    expect(parseEntries(JSON.stringify({ entries: library }))).toEqual(library)
    expect(parseEntries(toMarkdown(library).replaceAll('\n', '\r\n'))).toEqual(library)
  })

  it('keeps all six v2 fields through a form edit, local save, export and import', () => {
    const entry = {
      ...library[0],
      workedCases: library.find(e => e.workedCases?.length)!.workedCases,
      chapter: '  第六编 地方税  ',
      subChapter: '  特殊情形 ',
      complianceRedlines: ['  第一条  ', '', '第二条'],
    }
    const saved = mergeEntries([], [cleanEntryDraft(entry)])
    expect(saved).toEqual([{
      ...entry, chapter: '第六编 地方税', subChapter: '特殊情形', complianceRedlines: ['第一条', '第二条'],
    }])
    expect(saved[0].legalFramework?.taxpayer).toBeTruthy()
    expect(saved[0].rateTable?.rows[0][0]).toBeTruthy()
    expect(saved[0].workedCases?.[0].calculation).toBeTruthy()
    expect(parseEntries(JSON.stringify(saved))).toEqual(saved)
    expect(parseEntries(toMarkdown(saved))).toEqual(saved)
  })

  it('accepts legacy drafts with no v2 fields without introducing empty sections', () => {
    const legacy = { ...library[0] }
    for (const key of ['chapter', 'subChapter', 'legalFramework', 'rateTable', 'workedCases', 'complianceRedlines'] as const) {
      delete legacy[key]
    }
    expect(cleanEntryDraft(parseEntries(JSON.stringify(legacy))[0])).toStrictEqual(legacy)
  })

  it.each([
    { chapter: 3 },
    { subChapter: {} },
    { legalFramework: { taxpayer: '个人' } },
    { rateTable: { caption: '测试', columns: ['档位', '税率'], rows: [['1']] } },
    { rateTable: { caption: '测试', columns: ['税率'], rows: [[null]] } },
    { workedCases: [{ title: '试算', facts: '条件', calculation: 17, takeaway: '结论' }] },
    { complianceRedlines: ['条款', {}] },
  ])('rejects malformed encyclopedia fields in a batch (%j)', fields => {
    expect(() => parseEntries(JSON.stringify([library[0], { ...library[1], ...fields }]))).toThrow(/第 2 条/)
  })

  it('preserves unrelated drafts and drops unchanged baseline entries', () => {
    const added = { ...library[0], id: 'new-item' }
    const changed = { ...library[1], title: '校订稿' }
    expect(mergeEntries([added], [changed, library[2]])).toEqual([added, changed])
    expect(mergeEntries([added, changed], [library[1]])).toEqual([added])
  })

  it('rejects an entire invalid batch before applying changes', () => {
    const row = library[0]
    expect(() => parseEntries(JSON.stringify([row, row]))).toThrow(/重复/)
    expect(() => parseEntries(JSON.stringify([row, { ...library[1], taxBookDiffs: [{}] }]))).toThrow(/第 2 条/)
    expect(() => parseEntries(JSON.stringify({ ...row, journalEntries: [{ scenario: '测试', lines: [null] }] }))).toThrow()
    expect(() => parseEntries(JSON.stringify({ ...row, sourceIds: ['unknown'] }))).toThrow()
    expect(() => parseEntries(JSON.stringify({ ...row, title: '  ' }))).toThrow()
    expect(() => parseEntries(toMarkdown(library).trim().slice(0, -3))).toThrow()
  })
})
