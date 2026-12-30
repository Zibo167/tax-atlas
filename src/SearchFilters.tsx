import { ChevronDown } from 'lucide-react'
import { useData } from './data'
import { groups } from './libraryIndex'
import { libraryModules } from './libraryModules'
import { audienceTopics } from './audienceTopics'

const jurisdictions = new Map<string, string>(libraryModules.map(m => [m.id, m.title]))
jurisdictions.set('T2', groups.T2).set('T3', groups.T3)
const unique = (items: string[]) => [...new Set(items)]

type Props = {params:URLSearchParams; change:(changes:Record<string,string>)=>void; chips?:boolean}

export default function SearchFilters({params, change, chips=false}: Props) {
  const {entries,cn}=useData()
  const value=(key:string)=>params.get(key) || ''
  const tier=value('tier')
  const topics = new Map<string,string>(audienceTopics.map(t=>[t.code,t.name]))
  const firstYear = Math.min(...entries.map(e => Number(e.effectiveFrom.slice(0,4))))
  const facets = [
    {key:'group', label:'司法辖区', items:[...jurisdictions.keys()]},
    {key:'year', label:'适用年度', items:Array.from({length:Math.max(1,cn.taxYear-firstYear+1)},(_,i)=>String(cn.taxYear-i))},
    {key:'kind', label:'内容类型', items:['法规','工具','解读','速查']},
    {key:'topic', label:'专区主题', items:[...topics.keys()]},
    {key:'category', label:'内容性质', items:unique([...entries.map(e=>e.category),'税会差异','会计分录'])},
    {key:'status', label:'效力状态', items:unique(entries.map(e=>e.status))},
    {key:'tag', label:'实务标签', items:unique(entries.flatMap(e=>e.tags))},
  ]
  if (chips) {
    const active=[...facets,{key:'tier',label:'分级'},{key:'bookmarks',label:'收藏筛选'}].filter(f=>value(f.key))
    if (!active.length) return null
    return <div className="filter-chips">{active.map(({key,label})=>
      <button key={key} onClick={()=>change({[key]:'',entry:''})}>
        {label}{key!=='bookmarks' && ' · '+(topics.get(value(key)) || jurisdictions.get(value(key)) || value(key))} ×
      </button>)}</div>
  }
  return <>
  {facets.map(({ key, label, items }) => {
    const group = key === 'group'
    const selected = value(key)
    const display = (v: string) => group ? jurisdictions.get(v) || v : topics.get(v) || v
    return <label className="filter-pill" key={key} data-active={!!selected || (group && !!tier)}>
      <span>{display(selected) || (group && tier ? tier + ' 全部专题' : label)}</span><ChevronDown size={14} />
      <select aria-label={label} value={selected || (group && tier ? 'tier' : '')} onChange={e => {
        change({ [key]: e.target.value, entry: '', ...(key==='kind' && {mode:'stream'}), ...(group && { tier: '' }) })
      }}>
        <option value="">全部{label}</option>
        {group && tier && <option value="tier" disabled>{tier} 全部专题</option>}
        {items.map(v => <option key={v} value={v}>{display(v)}</option>)}
      </select>
    </label>
  })}
  </>
}
