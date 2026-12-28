import { sources, type Entry } from './studioModel'

// Build once per merged entry object. Keep citations searchable even when
// the article only references the underlying publication by its source ID.
const indexed = new WeakMap<Entry, string[]>()
function fields(entry:Entry){
  const cached = indexed.get(entry)
  if (cached) return cached
  const info = [entry.title, entry.taxType, ...entry.englishTerms,entry.docNumber,entry.summary,
    ...entry.tags,entry.status,entry.category,entry.jurisdiction,...entry.keyRules,...entry.nuancesAndPitfalls,
    ...entry.journalEntries?.flatMap(j=>[j.scenario,...j.lines.flatMap(l=>Object.values(l))])??[],
    ...entry.taxBookDiffs?.flatMap(d=>Object.values(d))??[],
    ...sources.filter(s=>entry.sourceIds.includes(s.id)).flatMap(s=>[s.docNumber,s.title,s.authority])]
  const result=info.map(v=>v.replaceAll('**','').toLowerCase())
  indexed.set(entry,result)
  return result
}

export function searchLibrary(entries:Entry[],query:string){
  const q=query.trim().toLowerCase()
  if(!q) return entries
  const words = q.split(/\s+/)
  return entries.map(entry=>{
    const all=fields(entry)
    const direct=all.findIndex(s=>s.includes(q))
    const score = direct>=0 ? direct : words.every(w=>all.some(s=>s.includes(w))) ? all.length+1 : -1
    return {entry,score}
  }).filter(r=>r.score>=0).sort((a,b)=>a.score-b.score).map(r=>r.entry)
}

export function excerpt(e:Entry, query:string){
  const q=query.trim().toLowerCase()
  if(!q || e.docNumber.toLowerCase().includes(q) || e.title.toLowerCase().includes(q)) return e.summary
  const list=fields(e)
  const field=list.slice(1).find(s=>s.includes(q))
  if(!field || e.summary.toLowerCase().includes(q)) return e.summary
  const from = Math.max(0,field.indexOf(q)-22)
  const fullText = [e.taxType,...e.englishTerms,e.docNumber,...e.keyRules,...e.nuancesAndPitfalls].find(s=>s.replaceAll('**','').toLowerCase()===field) ?? field
  return (from?'…':'')+fullText.slice(from,from+145)
}
export function entryGroup(entry: Entry) {
  return entry.tier==='T1' && entry.domain==='accounting' ? 'ACC' : entry.tier
}
export const groups:Record<string,string>={T1:'中国税法',ACC:'中国会计与税会差异',T2:'美国联邦',T3:'美国重点州',T4:'中欧与美欧跨境'}
