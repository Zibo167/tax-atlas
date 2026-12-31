import { ownerRules } from './ownerPolicy'
import { baseline, library, sources, type Entry } from './studioModel'
import { cashRules, incomeRules, vatRules } from './policy'
import { riskRules } from './engines/complianceEngine'
import type { comparisonTopics, sourceTopics, toolTopics } from './audienceTags'

type SourceId = keyof typeof sourceTopics
type References<Key extends string> = Partial<Record<Key, readonly SourceId[]>>

// References displayed by VatReferences, including the historical notices.
const vat = ['cn-npc-vat-law-2026', 'cn-2026-10', 'cn-sta-2026-4',
  'cn-2023-1', 'cn-2023-19', 'cn-sta-2023-1'] as const
const charges = ['cn-city-tax', 'cn-2016-12', 'cn-2023-12'] as const

// Direct links or document numbers in the existing panels and reports. A tool can
// cite different provisions per scenario. These are lookup links, not eligibility.
export const toolSources = {
  'cn-smart-diagnostic': ['cn-iit-law', 'cn-caishui-2008-83', 'cn-2023-30', 'cn-2024-21',
    'cn-caishui-2013-103', 'cn-2018-164', 'cn-caishui-2017-39', 'cn-2006-10',
    'cn-npc-vat-law-2026', 'cn-2026-10', 'cn-2023-1', 'cn-2023-19', 'cn-sta-2023-1', ...charges],
  'cn-salary-bonus': ['cn-2023-30', 'cn-2024-21', 'cn-iit-law'],
  'cn-couple': ['cn-gf-2023-13'],
  'cn-owner-company': ['cn-company-law-2024', 'cn-cit-law', 'cn-2023-12', 'cn-cit-regulations', 'cn-sta-2009-3', 'cn-iit-law', 'cn-sta-2018-61', 'cn-2006-10', 'cn-social-security-law', 'cn-hpf-2019', 'cn-hpf-2026'],
  'cn-entity-switch': [...vat, ...charges, 'cn-cit-law', 'cn-cit-regulations', 'cn-iit-law'],
  'cn-side-income': ['cn-iit-law','cn-sta-2018-61'],
  'cn-property-invest': ['cn-2016-101','cn-2015-101', 'cn-2023-25', 'cn-2020-3', 'cn-iit-law', ...vat],
  'us-invest-tax': ['us-irs-2026', 'us-ca-ftb', 'us-ny-dtf', 'us-wa-dor', 'us-de-rev',
    'us-fl-dor', 'us-tx-comptroller', 'us-nv-tax'],
  'us-loss-harvest': ['us-irs-pub550'],
  'us-accounts-sim': ['us-irs-2026'],
  'us-nra-ucits': ['us-treasury-treaties'],
  'us-equity-comp': ['us-irs-2026', 'us-irs-payroll-fica'],
} as const satisfies References<keyof typeof toolTopics>

export const comparisonSources = {
  vat,
  wizard: ['cn-iit-law', 'us-spt', 'us-cn-treaty', 'us-w8ben'],
} as const satisfies References<keyof typeof comparisonTopics>

// Keep each rule's own period, version and clause on its original object. Neither
// article dates nor all references of the parent are attributed to a table row.
export const articlePolicies = {
  'cn-iit-bonus-equity': incomeRules,
  'cn-vat-2026-core': vatRules,
}

function citingIds(index: Record<string, readonly string[]>, id: string) {
  return Object.keys(index).filter(key => index[key].includes(id))
}

export function sourceReferences(entries: readonly Entry[] = library) {
  const rules = [...incomeRules, ...vatRules, ...cashRules, ...ownerRules]
  return new Map(sources.map(({id}) => {
    const citing = entries.filter(entry => entry.sourceIds.includes(id))
    return [id, {
      entryIds: citing.map(e => e.id),
      contextTableIds: citing.filter(e => e.rateTable).map(e => e.id),
      policyRuleIds: rules.filter(r => r.references.some(s => s.id === id)).map(r => r.id),
      ruleVersions: Object.values(baseline).filter(r => r.sourceIds.includes(id)).map(r => r.version),
      riskRuleIds: riskRules.filter(r => r.sourceIds.includes(id)).map(r => r.id),
      toolIds: citingIds(toolSources, id),
      comparisonIds: citingIds(comparisonSources, id),
    }]
  }))
}
