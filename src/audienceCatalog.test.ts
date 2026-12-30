import { describe, expect, it } from 'vitest'
import {
  buildAudienceCatalog, catalogKey, classifyCatalog, countCatalog, forAudience, ownerTool, tagsFor, taskHref,
  type CatalogKind,
} from './audienceCatalog'
import { comparisonTopics, entryTopics, profileTopics, sourceTopics, tableOverrides, toolTopics } from './audienceTags'
import { audienceTopics, audienceOf } from './audienceTopics'
import { articlePolicies, comparisonSources, sourceReferences, toolSources } from './audienceReferences'
import { roadmap } from './audienceRoadmap'
import { matrices, plannerNames, wizardTab } from './catalog'
import { identities, riskRules } from './engines/complianceEngine'
import { searchLibrary, tableEntries } from './libraryIndex'
import { baseline, library, sources } from './studioModel'
import { ownerRules } from './ownerPolicy'
import { cashRules, incomeRules, vatRules } from './policy'

const items = buildAudienceCatalog()
const byKey = new Map(items.map(item => [catalogKey(item), item]))
const ids = (rows: readonly {id: string}[]) => rows.map(row => row.id)
const expectedIds = {
  entries: ids(library), tables: ids(tableEntries(library)), sources: ids(sources),
  tools: Object.keys(plannerNames), profiles: ids(identities), comparison: ids([...matrices, wizardTab]),
}
const totals = {
  entries: [98,54,82,38], tables: [71,42,56,27], sources: [94,78,72,56],
  tools: [12,12,4,4], profiles: [14,9,9,4], comparison: [5,4,5,4],
} as const
const kinds = Object.keys(expectedIds) as CatalogKind[]

describe('stable catalog IDs', () => {
  it.each(kinds)('covers each original %s ID once, with valid ordered labels', kind => {
    const expected = expectedIds[kind]
    const rows = items.filter(item => item.kind === kind)
    expect(new Set(expected).size).toBe(expected.length)
    expect(ids(rows)).toEqual(expected)
    if (kind === 'tables') {
      for (const id of Object.keys(tableOverrides)) expect(expected).toContain(id)
    } else {
      const assignments = {entries:entryTopics, sources:sourceTopics, profiles:profileTopics,
        tools:toolTopics, comparison:comparisonTopics}
      expect(Object.keys(assignments[kind]).sort()).toEqual([...expected].sort())
    }
    const codes = new Set(audienceTopics.map(t => t.code))
    for (const row of rows) {
      expect(row.id).toBeTruthy()
      expect(row.topics.length, row.id).toBeGreaterThan(0)
      expect(row.topics.every(code => codes.has(code))).toBe(true)
      expect([...new Set(row.topics)]).toEqual(row.topics)
      expect(row.audiences).toEqual([...new Set(row.topics.map(audienceOf))])
    }
  })

  it.each(kinds)('deduplicates repeated %s results in both views', kind => {
    const rows = items.filter(item => item.kind === kind)
    const personalRows = forAudience(rows, 'personal')
    const businessRows = forAudience(rows, 'business')
    const counts = countCatalog([...businessRows, ...personalRows, ...rows])
    const {unique, personal, business, shared, unclassified} = counts
    expect([unique, personal, business, shared]).toEqual(totals[kind])
    expect(unclassified).toBe(0)
    expect(personalRows.length + businessRows.length - shared).toBe(unique)
  })

  it('counts tables and articles separately but never duplicates shared records or coalesces equal URLs', () => {
    expect(byKey.size).toBe(items.length)
    const counts = countCatalog([...forAudience(items, 'personal'), ...forAudience(items, 'business')])
    expect(counts).toEqual({unique:294, personal:199, business:228, shared:133, unclassified:0})
    expect(counts.personal + counts.business - counts.shared).toBe(counts.unique)
    expect(new Set(sources.map(s => s.url)).size).toBeLessThan(sources.length)
    for (const entry of tableEntries(library)) {
      const key = entry.id
      expect(byKey.get('tables:' + key)).toMatchObject({
        href:'/library?entry=' + key + '#rates', title:entry.rateTable.caption,
      })
      expect(byKey.get('entries:' + key)?.href).toBe('/library?entry=' + key)
    }
  })

  it('is order independent by stable ID, preserves inputs and reuses normalized objects on a second pass', () => {
    const before = structuredClone({library, sources, baseline, riskRules})
    const input = library.map(entry => ({ kind:'entries' as const, id:entry.id, entry, custom:{revision:7} }))
    const once = classifyCatalog([...input, ...input])
    const twice = classifyCatalog(once)
    expect(twice).toEqual(once)
    expect(twice).toHaveLength(library.length)
    twice.forEach((row, i) => {
      expect(row).toBe(once[i])
      expect(row.entry).toBe(library[i])
      expect(row.custom).toBe(input[i].custom)
    })
    const again = classifyCatalog([...items, ...items])
    expect(again).toEqual(items)
    expect(again.every((item, i) => item === items[i])).toBe(true)
    for (const row of buildAudienceCatalog([...library].reverse())) expect(row).toEqual(byKey.get(catalogKey(row)))
    expect({library, sources, baseline, riskRules}).toEqual(before)
  })

  it('keeps unclassified local entries and tables available to global search', () => {
    const draft = {...tableEntries(library)[0], id:'local-only', title:'独立样本 Q73'}
    const merged = [...library, draft]
    const view = buildAudienceCatalog(merged)
    expect(countCatalog(view)).toMatchObject({unique:296, unclassified:2})
    expect(forAudience(view, 'all').filter(row => row.id === draft.id).map(r => r.kind)).toEqual(['entries','tables'])
    expect(searchLibrary(merged, '独立样本')).toContain(draft)
    expect(tagsFor('entries', 'constructor').topics).toEqual([])
    expect(forAudience(view, 'personal').some(row => row.id === draft.id)).toBe(false)
    expect(forAudience(view, 'business', false)).toBe(view)
  })
})

describe('navigation and source relationships', () => {
  it('resolves all 19 topic task lists and 17 roadmap directions to real objects', () => {
    expect(new Set(audienceTopics.map(t => t.code)).size).toBe(19)
    expect(audienceTopics.filter(t => t.audience === 'personal')).toHaveLength(8)
    expect(audienceTopics.filter(t => t.audience === 'business')).toHaveLength(11)
    for (const topic of audienceTopics) {
      expect(topic.name && topic.summary && topic.tasks.length).toBeTruthy()
      for (const task of topic.tasks) expect(byKey.get(catalogKey(task))?.topics).toContain(topic.code)
    }
    expect(new Set(roadmap.map(r => r.name)).size).toBe(17)
    for (const direction of roadmap) {
      expect(direction.available && direction.gap && direction.targets.length).toBeTruthy()
      for (const target of direction.targets) expect(taskHref(items, target)).toMatch(/^\//)
    }
    expect(roadmap.filter(r => r.targets.some(t=>t.id===ownerTool.id))).toHaveLength(2)
    const credit = roadmap.find(r => r.name === '境外所得抵免')!
    expect(taskHref(items, credit.targets[0])).toBe('/planners?tool=cn-property-invest&section=ftc')
    expect(ownerTool).toMatchObject({status:'available', audiences:['personal','business'], topics:['P3','B7']})
    expect(ownerTool.href).toBe('/planners?tool=cn-owner-company')
    expect(items.filter(item => item.id === ownerTool.id)).toHaveLength(1)
  })

  it('has no dangling tool, entry, identity, rule or source links', () => {
    for (const e of library) {
      if (e.linkedCalculator) expect(expectedIds.tools).toContain(e.linkedCalculator)
      for (const id of e.relatedIds) expect(expectedIds.entries).toContain(id)
    }
    const policy = [...incomeRules, ...vatRules, ...cashRules, ...ownerRules]
    const citations = [...library, ...riskRules, ...Object.values(baseline)].map(row => row.sourceIds)
    for (const refs of [...citations, ...policy.map(r => ids(r.references)), ...Object.values(toolSources),
      ...Object.values(comparisonSources)]) {
      expect(new Set(refs).size).toBe(refs.length)
      for (const id of refs) expect(expectedIds.sources).toContain(id)
    }
    for (const r of riskRules) {
      for (const id of r.identities ?? []) expect(expectedIds.profiles).toContain(id)
      for (const id of r.relatedEntryIds) expect(expectedIds.entries).toContain(id)
    }
    const index = sourceReferences()
    expect([...index.keys()]).toEqual(expectedIds.sources)
    for (const [id, refs] of index) {
      expect(Object.values(refs).flat().length, id).toBeGreaterThan(0)
      const citing = library.filter(e => e.sourceIds.includes(id))
      expect(refs.entryIds).toEqual(ids(citing))
      expect(refs.contextTableIds).toEqual(ids(tableEntries(citing)))
      expect(refs.riskRuleIds).toEqual(ids(riskRules.filter(r => r.sourceIds.includes(id))))
      expect(refs.policyRuleIds).toEqual(ids(policy.filter(r => ids(r.references).includes(id))))
      for (const tool of refs.toolIds) expect(expectedIds.tools).toContain(tool)
      for (const tab of refs.comparisonIds) expect(expectedIds.comparison).toContain(tab)
    }
    expect(index.get('us-spt')).toMatchObject({entryIds:[], comparisonIds:['wizard']})
    expect(index.get('cn-2006-10')?.policyRuleIds).toContain('fund')
  })

  it('keeps narrower table subjects and the periods of individual provisions', () => {
    const mixed = 'cn-iit-bonus-equity'
    expect(tagsFor('entries', mixed).audiences).toEqual(['personal','business'])
    expect(tagsFor('tables', mixed).topics).toEqual(['P1'])
    expect(tagsFor('sources', 'cn-2024-21').topics).not.toContain('B7')
    const policies = articlePolicies[mixed]
    expect(policies.find(p => p.id === 'pension')).toMatchObject({effectiveTo:null, endStatus:'not_specified'})
    for (const id of ['exp-cn-bonus','exp-cn-equity']) {
      expect(policies.find(p => p.id === id)?.effectiveTo).toBe('2027-12-31')
    }
    for (const item of items) expect(item).not.toHaveProperty('effectiveTo')
  })
})
