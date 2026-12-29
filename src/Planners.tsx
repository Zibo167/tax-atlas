import { ruleVersion } from './studioModel'
import { Link, useSearchParams } from 'react-router-dom'
import { lazy } from 'react'
import { LockKeyhole } from 'lucide-react'
import { sources, useData } from './data'
import { defaultCnPlanner, plannerCount, plannerNames } from './catalog'
import { tableEntries } from './libraryIndex'
import { Currency } from './planners/format'
import './planners/planner.css'

const SmartDiagnostic = lazy(()=>import('./planners/SmartDiagnostic').then(m=>({default:m.SmartDiagnostic})))
const China = lazy(()=>import('./planners/China'))
const USA = lazy(()=>import('./planners/USA'))
const suites = [
  { id:'cn', name:'中国个人全覆盖', first:defaultCnPlanner },
  { id:'us', name:'美国投资专项', first:'us-invest-tax' },
].map(suite=>({...suite, tools:Object.entries(plannerNames).filter(([id])=>id.startsWith(suite.id+'-'))}))

export default function Planners() {
  const [params,setParams] = useSearchParams()
  const requested=params.get('tool') ?? ''
  const tool = Object.hasOwn(plannerNames,requested)?requested:defaultCnPlanner
  const isCN = tool.startsWith('cn-')
  const {cn,us,cnDraft,usDraft,entries} = useData()
  const rules = isCN ? cn : us
  const draft = isCN ? cnDraft : usDraft
  const group = tool === 'us-equity-comp' ? (params.get('mode') === 'iso' ? 'federal.amt' : 'federal.equityComp') : ''
  const studio = '/studio?tab=rules&region=' + (isCN ? 'cn' : 'us') + (group ? '&group=' + group : '')
  return <>
    <header className="suite-row">
      <div className="page-title"><div className="eyebrow">Tax Planners</div><h1>税收筹划计算器</h1></div>
      <div className="suites">
        {suites.map(suite=><Link key={suite.id} data-on={tool.startsWith(suite.id+'-')} to={'?tool='+suite.first}>
          <span>{suite.id.toUpperCase()}</span> {suite.name}
        </Link>)}
      </div>
      <div className="privacy flex items-start gap-2"><LockKeyhole size={16} className="mt-1 shrink-0"/>{plannerCount} 个计算器均在浏览器本地运行，数据不会上传。</div>
      <div className="suite-references small">
        <Link to="/library">{entries.length} 篇词条</Link>
        <Link to="/library?mode=tables">{tableEntries(entries).length} 张速查表</Link>
        <Link to="/studio?tab=sources">{sources.length} 条官方来源</Link>
      </div>
    </header>
    <nav aria-label="选择计算工具" className="tab-row suite-tabs">
      {suites[isCN?0:1].tools.map(([id,name])=>
        <Link key={id} to={'?tool='+id} aria-current={id===tool?'page':undefined}>{name}</Link>)}
    </nav>
    <div className="tool-name flex items-center flex-wrap gap-3">
      <h2>{plannerNames[tool]}</h2>
      <select aria-label="切换计算工具" value={tool} onChange={e=>setParams({tool:e.target.value})}>
        {suites.map(suite=><optgroup key={suite.id} label={suite.name}>
          {suite.tools.map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </optgroup>)}
      </select>
      <Link className={'tag '+(draft?'caution':'')} to={studio}>{draft?'本地草稿':'规则版本'} · {rules.jurisdiction} {rules.version}</Link>
    </div>
    <p className="small rule-changes">{ruleVersion(isCN ? 'cn' : 'us', rules, draft)}</p>
    <Currency.Provider value={isCN?'¥':'$'}>
      {tool===defaultCnPlanner ? <SmartDiagnostic rules={cn} draft={cnDraft}/> :
        isCN ? <China key={tool} tool={tool} rules={cn}/> : <USA key={tool} tool={tool} rules={us}/>}
    </Currency.Provider>
  </>
}
