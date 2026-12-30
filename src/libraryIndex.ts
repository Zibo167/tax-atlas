import { plannerNames, wizardTab } from './catalog'
import { sources, type Entry, type EntryRateTable } from './studioModel'

// Keep offsets identical to the displayed text for highlighting full-width
// punctuation, rates and references such as 财税〔2016〕101号.
function normalize(text: string) {
  return text.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[〔【]/g, '[').replace(/[〕】]/g, ']')
}

const citation = /(财政部[\s、,]*(?:国家)?税务总局公告|(?:国家)?税务总局公告|财税|法释|财会|国发)?\s*(?:[[(]\s*(\d{4})\s*[\])]|(\d{4})\s*年)\s*第?\s*(\d+)\s*号/g

function terms(query: string) {
  const compact = normalize(query.trim()).replace(citation,
    (_, issuer, y, year, number) => ' ' + (issuer || '').replace(/[\s、,]/g, '') + (y || year) + '年' + number + '号 ')
    .replace(/(10|30)\s+万/g, '$1万')
  return compact.split(/\s+/).filter(Boolean).map(word => {
    const ref = /^(\D*)(\d{4})年(\d+)号$/.exec(word)
    if (ref) {
      let issuer = ref[1]
      if (issuer.startsWith('财政部')) issuer = '财政部[\\s、,]*(?:国家)?税务总局公告'
      else if (issuer.endsWith('税务总局公告')) issuer = '(?:国家)?税务总局公告'
      return (issuer ? issuer + '\\s*' : '') + '(?:[[(]\\s*' + ref[2] + '\\s*[\\])]|' + ref[2] + '\\s*年)\\s*第?\\s*' + ref[3] + '\\s*号'
    }
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const pattern = escaped.replace(/季(?:度)?|(10|30)万|[13]00,?000|\d{4,}/g, part => {
      if (part.startsWith('季')) return '季(?:度)?'
      if (/^(10|30)(万|0,?000)$/.test(part)) {
        const base = part.slice(0, 2)
        return '(?<!\\d)(?:' + base + '\\s*万|' + base + '0,?000(?!\\d))'
      }
      return part.replace(/\B(?=(?:\d{3})+$)/g, ',?')
    })
    return /^\d+(?:\.\d+)?%$/.test(word) ? '(?<!\\d|\\d\\.)' + pattern : pattern
  })
}

function issuerFilter(query: string) {
  const issuer = normalize(query).matchAll(citation).next().value?.[1]
  if (!issuer?.endsWith('税务总局公告')) return
  const joint = issuer.includes('财政部')
  return (s: typeof sources[number]) => s.authority.includes('税务总局') && s.authority.includes('财政部') === joint
}

function sourceFields(s: typeof sources[number]) {
  return [s.docNumber, s.title, s.authority, s.keywords, s.clause, s.effectiveFrom, s.effectiveTo, s.id]
}

export function matchSources(query: string, directory: readonly (typeof sources[number])[] = sources) {
  const parts = terms(query).map(w => new RegExp(w, 'i'))
  const issuer = issuerFilter(query)
  return directory.filter(s => (!issuer || issuer(s)) && parts.every(part =>
    sourceFields(s).some(field => field && part.test(normalize(field)))))
}

const toolTerms: Record<string, string> = {
  'cn-owner-company': '股东分红 老板工资 工资加分红 利润分配 部分留存 企业期末现金 个人实收 四方案',
  'cn-entity-switch': '小规模纳税人 增值税 月10万 季度30万 起征点 个体户 公司',
  'us-equity-comp': 'RSU ISO AMT ESPP 股权激励 补税 行权',
  'cn-smart-diagnostic': '税负 现金流 养老金 年金 健康险',
}
const tools = [
  { title: '合规风险预判', to: '/compliance', keywords: '稽查 红线 私卡 5472 fbar 720 3916 离境税 compliance radar 小规模纳税人 季度30万' },
  ...Object.entries(plannerNames).map(([id, title]) => ({ title, to: '/planners?tool=' + id, keywords: toolTerms[id] || '' })),
  { title: wizardTab.name, to: '/compare?tab=' + wizardTab.id, keywords: '税务居民 SPT F-1 FIG DTA WHT 预提税' },
]

export function searchAtlas(entries: Entry[], query: string) {
  const parts = terms(query).map(w => new RegExp(w, 'i'))
  return {
    knowledge: searchLibrary(entries, query),
    regulations: parts.length ? matchSources(query) : [],
    tools: tools.filter(tool => parts.every(re => re.test(tool.title + ' ' + tool.to + ' ' + tool.keywords))),
  }
}

export function highlightRanges(text: string, query: string) {
  const words = terms(query)
  if (!words.length) return []
  const pattern = new RegExp([words.join('\\s+'), ...words].join('|'), 'gi')
  return Array.from(normalize(text).matchAll(pattern), match => [match.index, match.index + match[0].length])
}

type Field = { raw: string; text: string; rank: number }
const indexed = new WeakMap<Entry, Field[]>()
function fields(e: Entry) {
  const cached = indexed.get(e)
  if (cached) return cached
  // Rank by field, independent of how many rows, rules or aliases precede a hit.
  const groups = [
    [e.taxType, e.title, ...e.englishTerms, e.docNumber, e.subChapter],
    [e.summary, e.chapter, ...e.tags, e.status, e.category, e.jurisdiction, e.effectiveFrom, e.effectiveTo],
    [
      ...Object.values(e.legalFramework ?? {}),
      e.rateTable?.caption, ...e.rateTable?.columns ?? [], ...e.rateTable?.rows.flat() ?? [],
      ...e.keyRules, ...e.nuancesAndPitfalls,
      ...e.workedCases?.flatMap(c => Object.values(c)) ?? [],
      ...e.complianceRedlines ?? [],
      ...e.journalEntries?.flatMap(j => [j.scenario, ...j.lines.flatMap(l => Object.values(l))]) ?? [],
      ...e.taxBookDiffs?.flatMap(d => Object.values(d)) ?? [],
    ],
    sources.filter(s => e.sourceIds.includes(s.id)).flatMap(sourceFields),
  ]
  const result = groups.flatMap((group, rank) => group.flatMap(raw =>
    typeof raw === 'string' ? [{ raw, text: normalize(raw.replaceAll('**', '')), rank }] : []))
  indexed.set(e, result)
  return result
}

export type TableEntry = Entry & { rateTable: EntryRateTable }

export function tableEntries(entries: readonly Entry[]) {
  return entries.filter((entry): entry is TableEntry => !!entry.rateTable)
}

export function matchesText(text: string, query: string) {
  const field = normalize(text)
  return terms(query).every(part => new RegExp(part, 'i').test(field))
}

export function rankedEntries(entries: Entry[], query: string) {
  const words = terms(query)
  if (!words.length) return entries.map(entry => ({entry, score: 0}))
  const phrase = new RegExp(words.join('\\s+'), 'i')
  const parts = words.map(w => new RegExp(w, 'i'))
  const issuer = issuerFilter(query)
  const applicable = issuer && matchSources(query)
  return entries.flatMap(entry => {
    if (applicable && !applicable.some(s => entry.sourceIds.includes(s.id))) return []
    const all = fields(entry)
    const match = all.find(f => phrase.test(f.text))
    if (match) {
      const exact = match.text.match(phrase)?.[0].length === match.text.length
      return [{ entry, score: 2 * match.rank + (exact ? 0 : 1) }]
    }
    if (parts.length < 2 || !parts.every(part => all.some(f => part.test(f.text)))) return []
    return [{ entry, score: 8 }]
  }).sort((a, b) => a.score - b.score)
}

export function searchLibrary(entries: Entry[], query: string) {
  return rankedEntries(entries, query).map(r => r.entry)
}

export function excerpt(e: Entry, query: string, context: 'card' | 'global' = 'card') {
  const words = terms(query)
  const fallback = context === 'global' ? '' : e.summary
  if (!words.length) return fallback
  // The global palette only shows the title. Cards also show the chapter and
  // document number, so keep their summary when the match is already visible.
  const visible = context === 'global' ? [e.title] : [e.title, e.docNumber, e.chapter]
  const all = fields(e)
  const shown = all.filter(f => visible.includes(f.raw))
  const remaining = words.filter(w => {
    const word = new RegExp(w, 'i')
    return !shown.some(f => word.test(f.text))
  })
  if (!remaining.length) return fallback
  const phrase = new RegExp(words.join('\\s+'), 'i')
  const anyWord = new RegExp(remaining.join('|'), 'i')
  const field = all.find(f => phrase.test(f.text)) ?? all.find(f => anyWord.test(f.text))
  if (!field) return fallback
  // Keep the hit near the beginning of the two-line preview. Preserve bold
  // boundaries when starting midway through a long rule or calculation.
  let skip = Math.max(0, field.text.search(phrase.test(field.text) ? phrase : anyWord) - 18)
  if (!skip) return field.raw
  const chunks = field.raw.split('**')
  while (skip > chunks[0].length) skip -= chunks.shift()!.length
  return '…' + (chunks.length % 2 ? '' : '**') + chunks.join('**').slice(skip)
}

export function entryGroup(entry: Entry) {
  return entry.tier==='T1' && entry.domain==='accounting' ? 'ACC' : entry.tier
}
export const groups:Record<string,string>={T1:'中国税法',ACC:'中国会计与税会差异',T2:'美国联邦',T3:'美国重点州',T4:'中欧与美欧跨境'}
