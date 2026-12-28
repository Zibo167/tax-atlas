import { describe, expect, it } from 'vitest'
import {
  activeRules, baseline, daysLeft, library, mergeEntries, parameters, parseEntries, toMarkdown, withParameter,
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

  it('synchronizes expiry dates, counting local calendar days across year boundaries', () => {
    const changed = activeRules('cn', { 'expiringPolicies.0.effectiveTo': '2028-02-29' })
    expect(changed.annualBonusSeparate.effectiveTo).toBe('2028-02-29')
    expect(() => activeRules('cn', { 'expiringPolicies.0.effectiveTo': '2026-02-29' })).toThrow()
    const now = new Date(2026, 11, 31, 23, 59)
    expect(daysLeft('2026-12-31', now)).toBe(0)
    expect(daysLeft('2027-01-01', now)).toBe(1)
    expect(daysLeft('2026-12-30', now)).toBe(-1)
  })
})

describe('Policy Studio · batch knowledge updates', () => {
  it('round trips every journal, nuance and difference in JSON and Markdown', () => {
    expect(parseEntries(JSON.stringify({ entries: library }))).toEqual(library)
    expect(parseEntries(toMarkdown(library).replaceAll('\n', '\r\n'))).toEqual(library)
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
