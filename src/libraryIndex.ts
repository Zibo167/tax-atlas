import { sources, type Entry, type EntryRateTable } from './studioModel'

// Keep offsets identical to the displayed text for highlighting full-width
// punctuation, rates and references such as 财税〔2016〕101号.
function normalize(text: string) {
  return text.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[〔【]/g, '[').replace(/[〕】]/g, ']')
}

function terms(query: string) {
  return normalize(query.trim()).split(/\s+/).filter(Boolean).map(word => {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Also find $40,400 with 40400, but never highlight 3% inside 13% or 0.3%.
    const pattern = escaped.replace(/\d{4,}/g, digits => digits.replace(/\B(?=(?:\d{3})+$)/g, ',?'))
    return /^\d+(?:\.\d+)?%$/.test(word) ? '(?<!\\d|\\d\\.)' + pattern : pattern
  })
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
    sources.filter(s => e.sourceIds.includes(s.id)).flatMap(s => [s.docNumber, s.title, s.authority]),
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

export function searchLibrary(entries: Entry[], query: string) {
  const words = terms(query)
  if (!words.length) return entries
  const phrase = new RegExp(words.join('\\s+'), 'i')
  const parts = words.map(w => new RegExp(w, 'i'))
  return entries.flatMap(entry => {
    const all = fields(entry)
    const match = all.find(f => phrase.test(f.text))
    if (match) {
      const exact = match.text.match(phrase)?.[0].length === match.text.length
      return [{ entry, score: 2 * match.rank + (exact ? 0 : 1) }]
    }
    if (parts.length < 2 || !parts.every(part => all.some(f => part.test(f.text)))) return []
    return [{ entry, score: 8 }]
  }).sort((a, b) => a.score - b.score).map(r => r.entry)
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
