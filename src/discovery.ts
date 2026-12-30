import { tagsFor, type CatalogKind } from './audienceCatalog'
import { matrices, plannerNames } from './catalog'
import { comparisons, type Entry } from './data'
import { entryGroup, highlightRanges, matchSources, matchesText, rankedEntries, searchAtlas, tableEntries } from './libraryIndex'
import { moduleId } from './libraryModules'
import { filterKeys, scoped, type Scope } from './scope'
import type { entryTopics, toolTopics } from './audienceTags'
import { articlePolicies } from './audienceReferences'
import { sources } from './studioModel'

type Recommendations = {
  entries: (keyof typeof entryTopics)[]
  tools: (keyof typeof toolTopics)[]
}
const tasks: Record<string, Record<Exclude<Scope,'all'>, Recommendations>> = {
  年终奖: {
    personal: {entries:['cn-iit-bonus-equity','cn-prac-iit-annual-filing','cn-iit-comprehensive'], tools:['cn-salary-bonus','cn-smart-diagnostic']},
    business: {entries:['cn-acc-payroll-sharebased','cn-cit-deduction-caps','cn-iit-bonus-equity'], tools:[]},
  },
  股东分红: {
    personal: {entries:['cn-iit-dividend-capital','cn-iit-property-equity-transfer','cn-iit-company-car-house-planning'], tools:['cn-property-invest']},
    business: {entries:['cn-ind-startup-lifecycle','cn-iit-dividend-capital','cn-acc-lt-equity-consolidation','cn-cit-core-income'], tools:['cn-entity-switch']},
  },
}

export function inScope(kind: CatalogKind, id: string, scope: Scope) {
  return scope === 'all' || tagsFor(kind,id).audiences.includes(scope)
}

function unique<T>(rows: T[], key: (row: T) => string) {
  return [...new Map(rows.map(row => [key(row), row])).values()]
}

export function duringYear(from: string | null, to: string | null, year: string) {
  return !year || (!!from && from.slice(0,4) <= year && (!to || to.slice(0,4) >= year))
}

export function filterEntries(entries: Entry[], params: URLSearchParams, bookmarks: ReadonlySet<string>) {
  const value = (key: string) => params.get(key) || ''
  const category = value('category'), group = value('group'), topic = value('topic')
  return entries.filter(e =>
    (value('bookmarks') !== '1' || bookmarks.has(e.id)) &&
    (!value('tier') || value('tier') === e.tier) &&
    (!group || moduleId(e) === group || entryGroup(e) === group) &&
    (!category || e.category === category || (category === '税会差异' && e.taxBookDiffs?.length) ||
      (category === '会计分录' && e.journalEntries?.length)) &&
    (!value('status') || value('status') === e.status) &&
    (!value('tag') || e.tags.includes(value('tag'))) &&
    (!topic || tagsFor('entries',e.id).topics.some(code => code === topic)) &&
    (duringYear(e.effectiveFrom, e.effectiveTo, value('year')) ||
      (Object.hasOwn(articlePolicies,e.id) && articlePolicies[e.id as keyof typeof articlePolicies]
        .some(rule=>rule.references.some(s=>duringYear(s.effectiveFrom,s.effectiveTo,value('year')))))))
}

// Scope is a view, never an authorization check. An exact reference and its
// explanations can cross the audience boundary. Keep explicit filters independent.
export function discover(entries: Entry[], query: string, scope: Scope, params = new URLSearchParams()) {
  const q = query.trim()
  const kind = params.get('kind')
  const show = (key: string) => !kind || key === kind
  const exact = (s: string) => !!q && highlightRanges(s, q).some(([a,b]) => a === 0 && b === s.length)
  const picks = Object.hasOwn(tasks,q) ? tasks[q] : undefined
  const recommended = (key: keyof Recommendations): string[] => !picks ? [] :
    scope === 'all' ? [...picks.personal[key], ...picks.business[key]] : picks[scope][key]
  const position = (ids: string[], id: string) => ids.includes(id) ? ids.indexOf(id) : 100
  const year = params.get('year') || ''
  const constrained = filterKeys.some(k => k !== 'kind' && k !== 'year' && params.get(k))
  const refs = new Set(entries.flatMap(e => e.sourceIds))
  const regulations = unique(q ? matchSources(q) : kind === '法规' ? sources : [], s => s.id)
    .filter(s => (!constrained || refs.has(s.id)) && duringYear(s.effectiveFrom,s.effectiveTo,year))
    .map(s => ({s, exact: exact(s.docNumber) || exact(s.title)}))
    .filter(({s,exact}) => exact || inScope('sources',s.id,scope))
    .sort((a,b) => Number(b.exact) - Number(a.exact) ||
      (b.s.effectiveFrom || '').localeCompare(a.s.effectiveFrom || ''))
  const exactRefs = new Set(regulations.filter(r => r.exact).map(r => r.s.id))
  const preferred = recommended('entries')
  const scores = new Map(rankedEntries(entries,q).map(({entry,score}) => [entry.id,score]))
  const knowledge = unique(entries,e => e.id).flatMap(e => {
    const direct = exact(e.title) || exact(e.docNumber || '') || e.sourceIds.some(s => exactRefs.has(s)) || (!!e.rateTable && exact(e.rateTable.caption))
    if (!direct && (!inScope('entries',e.id,scope) || (!scores.has(e.id) && !preferred.includes(e.id)))) return []
    const rank = direct ? -1 : preferred.includes(e.id) ? preferred.indexOf(e.id) : 100 + (scores.get(e.id) ?? 0)
    return [{e,rank}]
  }).sort((a,b) => a.rank - b.rank || (q ? b.e.effectiveFrom.localeCompare(a.e.effectiveFrom) : 0))
    .map(r => r.e)

  const toolIds = recommended('tools')
  const rows = [comparisons.jurisdictionMatrix, comparisons.accountingMatrix, comparisons.dtaMatrix, comparisons.vatLaw2026Diff]
  const tools = unique([
    ...searchAtlas([],q).tools,
    ...toolIds.map(id => ({title:plannerNames[id],to:'/planners?tool=' + id})),
    ...matrices.flatMap((tab,i) => matchesText(tab.name + tab.id + JSON.stringify(rows[i]),q)
      ? [{title:tab.name, to:'/compare?tab=' + tab.id}] : []),
  ], t => t.to).flatMap(t => {
    const id = t.to.split('=')[1]
    const type = t.to.startsWith('/compare') ? 'comparison' : 'tools'
    if (id && !exact(t.title) && !inScope(type,id,scope)) return []
    if (id==='cn-owner-company') {
      if (year && year!=='2026') return []
      if (constrained && !entries.some(e=>tagsFor('entries',e.id).topics.some(code=>tagsFor('tools',id).topics.includes(code)))) return []
    } else if ((constrained || year) && !entries.some(e => e.linkedCalculator === id && !!id)) return []
    return [{title:t.title, to:scoped(t.to,scope), rank:exact(t.title) ? -1 : position(toolIds,id)}]
  }).sort((a,b) => a.rank - b.rank)
  const tables = tableEntries(knowledge).filter(e => exact(e.rateTable.caption) ||
    (inScope('tables',e.id,scope) && (!params.get('topic') || tagsFor('tables',e.id).topics.some(c => c === params.get('topic')))))

  return {
    knowledge:show('解读') ? knowledge : [],
    regulations:show('法规') ? regulations.map(r => r.s) : [],
    tools:show('工具') && (q || kind) ? tools : [],
    tables:show('速查') ? tables : [],
  }
}
