import { matrices, plannerNames, wizardTab } from './catalog'
import { identities } from './engines/complianceEngine'
import { tableEntries } from './libraryIndex'
import { library, sources, type Entry } from './studioModel'
import { audienceOf, type Audience, type TaskTarget, type TopicCode } from './audienceTopics'
import { comparisonTopics, entryTopics, profileTopics, sourceTopics, tableOverrides, toolTopics } from './audienceTags'

export interface Tags {
  readonly topics: readonly TopicCode[]
  readonly audiences: readonly Audience[]
}

export type CatalogKind = 'entries' | 'tables' | 'sources' | 'tools' | 'profiles' | 'comparison'
export interface CatalogKey { kind: CatalogKind; id: string }
export type CatalogItem = CatalogKey & Tags & { title: string; href: string }

// A rateTable has no independent ID in v2. Preserve its key and namespace across types.
export function catalogKey({kind, id}: CatalogKey) {
  return kind + ':' + id
}

export function taskHref(items: readonly CatalogItem[], target: TaskTarget) {
  const item = items.find(row => row.kind === target.kind && row.id === target.id)
  if (!item) return undefined
  return 'section' in target ? item.href + '&section=' + target.section : item.href
}

const topicsByKind: Record<CatalogKind, Readonly<Record<string, readonly TopicCode[]>>> = {
  entries: entryTopics, tables: tableOverrides, sources: sourceTopics,
  tools: toolTopics, profiles: profileTopics, comparison: comparisonTopics,
}

export function tagsFor(kind: CatalogKind, id: string): Tags {
  const index = topicsByKind[kind === 'tables' && !Object.hasOwn(tableOverrides, id) ? 'entries' : kind]
  const topics = Object.hasOwn(index, id) ? index[id] : []
  return { topics, audiences: [...new Set(topics.map(audienceOf))] }
}

function sameTags(item: CatalogKey & Partial<Tags>, tags: Tags): item is CatalogKey & Tags {
  const same = (a: readonly string[] | undefined, b: readonly string[]) =>
    Array.isArray(a) && a.length === b.length && a.every((value, i) => value === b[i])
  return same(item.topics, tags.topics) && same(item.audiences, tags.audiences)
}

// Only the catalog projection is tagged. Never persist tags into Studio drafts or policy data.
export function classifyCatalog<T extends CatalogKey>(items: readonly T[]): (T & Tags)[] {
  const unique = new Map<string, T & Tags>()
  for (const item of items) {
    const key = catalogKey(item)
    if (unique.has(key)) continue
    const tags = tagsFor(item.kind, item.id)
    unique.set(key, sameTags(item, tags) ? item : { ...item, ...tags })
  }
  return [...unique.values()]
}

export function buildAudienceCatalog(entries: readonly Entry[] = library): CatalogItem[] {
  const items: (CatalogKey & { title: string; href: string })[] = []
  for (const {id, title} of entries) {
    items.push({kind:'entries', id, title, href:'/library?entry=' + id})
  }
  for (const {id, rateTable} of tableEntries(entries)) {
    items.push({kind:'tables', id, title:rateTable.caption, href:'/library?entry=' + id + '#rates'})
  }
  for (const {id, title, url} of sources) items.push({kind:'sources', id, title, href:url})
  for (const [id, title] of Object.entries(plannerNames)) {
    items.push({kind:'tools', id, title, href:'/planners?tool=' + id})
  }
  for (const {id, label} of identities) {
    items.push({kind:'profiles', id, title:label, href:'/compliance?identity=' + id})
  }
  for (const {id, name} of [...matrices, wizardTab]) {
    items.push({kind:'comparison', id, title:name, href:'/compare?tab=' + id})
  }
  return classifyCatalog(items)
}

// No audience is a permission boundary. Unknown IDs and local drafts stay in the global view.
export function forAudience<T extends Tags>(items: readonly T[], scope: Audience | 'all', enabled = true) {
  if (!enabled || scope === 'all') return items
  return items.filter(item => item.audiences.includes(scope))
}

export function countCatalog(items: readonly (CatalogKey & Tags)[]) {
  const all = new Set<string>(), personal = new Set<string>(), business = new Set<string>()
  for (const item of items) {
    const key = catalogKey(item)
    all.add(key)
    if (item.audiences.includes('personal')) personal.add(key)
    if (item.audiences.includes('business')) business.add(key)
  }
  const shared = [...personal].filter(key => business.has(key)).length
  return {
    unique: all.size, personal: personal.size, business: business.size, shared,
    unclassified: all.size - (personal.size + business.size - shared),
  }
}

export const ownerTool = {
  id:'cn-owner-company', name:plannerNames['cn-owner-company'], href:'/planners?tool=cn-owner-company',
  status:'available', ...tagsFor('tools','cn-owner-company'),
} as const
