import { ruleVersion } from './studioModel'
import { Link, useSearchParams } from 'react-router-dom'
import ScopeBar from './ScopeBar'
import { scopeOf, scoped } from './scope'
import { DraftScope, plannerKey } from './planners/usePlannerDraft'
import { lazy, useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { sources, useData } from './data'
import { defaultCnPlanner, plannerCount, plannerNames } from './catalog'
import { tableEntries } from './libraryIndex'
import { Currency } from './planners/format'
import './planners/planner.css'

const SmartDiagnostic = lazy(()=>import('./planners/SmartDiagnostic').then(m=>({default:m.SmartDiagnostic})))
const OwnerCompany = lazy(()=>import('./planners/OwnerCompany'))
const China = lazy(()=>import('./planners/China'))
const USA = lazy(()=>import('./planners/USA'))
const suites = [
  { id:'cn', name:'中国个人全覆盖', first:defaultCnPlanner },
  { id:'us', name:'美国投资专项', first:'us-invest-tax' },
].map(suite=>({...suite, tools:Object.entries(plannerNames).filter(([id])=>id.startsWith(suite.id+'-'))}))

export default function Planners() {
  const [params,setParams] = useSearchParams()
  const scope = scopeOf('/planners',params)
  const [copied,setCopied] = useState('')
  const requested=params.get('tool') ?? ''
  const tool = Object.hasOwn(plannerNames,requested)?requested:defaultCnPlanner
  const isCN = tool.startsWith('cn-')
  const {cn,us,cnDraft,usDraft,entries} = useData()
  const rules = isCN ? cn : us
  const draft = isCN ? cnDraft : usDraft
  const group = tool === 'us-equity-comp' ? (params.get('mode') === 'iso' ? 'federal.amt' : 'federal.equityComp') : ''
  const studio = '/studio?tab=rules&region=' + (isCN ? 'cn' : 'us') + (group ? '&group=' + group : '')
  const href = scoped('/planners?tool='+tool,scope)
  const key = plannerKey(tool,rules)
  const salary = tool==='cn-salary-bonus'
  const entity = tool==='cn-entity-switch'
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(href,location.origin).href)
      setCopied(href)
    } catch { setCopied('failed') }
  }
  return <>
    <header className="suite-row">
      <div className="page-title"><div className="eyebrow">Tax Planners</div><h1>税收筹划计算器</h1></div>
      <div className="suites">
        {suites.map(suite=><Link key={suite.id} data-on={tool.startsWith(suite.id+'-')} to={scoped('?tool='+suite.first,scope)}>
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
        <Link key={id} to={scoped('?tool='+id,scope)} aria-current={id===tool?'page':undefined}>{name}</Link>)}
    </nav>
    <div className="tool-name flex items-center flex-wrap gap-3">
      <h2>{plannerNames[tool]}</h2>
      <select aria-label="切换计算工具" value={tool} onChange={e=>setParams({tool:e.target.value,...(scope!=='all' && {scope})})}>
        {suites.map(suite=><optgroup key={suite.id} label={suite.name}>
          {suite.tools.map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </optgroup>)}
      </select>
      <Link className={'tag '+(draft?'caution':'')} to={studio}>{draft?'本地草稿':'规则版本'} · {rules.jurisdiction} {rules.version}</Link>
    </div>
    <p className="small rule-changes">{ruleVersion(isCN ? 'cn' : 'us', rules, draft)}</p>
    <div className="tool-context">
      <ScopeBar scope={scope} change={next=>{
        const updated=new URLSearchParams({tool})
        for (const name of ['state','section','mode']) if (params.get(name)) updated.set(name,params.get(name)!)
        if (next!=='all') updated.set('scope',next)
        setParams(updated)
      }}/>
      {entity && <span>{scope==='business'?'企业视角 · 对照公司成本与税负':'个人、个体户、公司 · 对照税后实收'}，切换仅改变提示。</span>}
      {(salary || entity) && <>
        <Link to={scoped('/library?entry='+(salary?'cn-iit-bonus-equity':'cn-iit-individual-biz'),scope)}>{salary?'年终奖与股权激励解读':'个人经营解读'}</Link>
        <Link to={scoped('/library?entry='+(salary?'cn-iit-bonus-equity':'cn-vat-2026-core')+'#sources',scope)}>官方依据 →</Link>
      </>}
    </div>
    <DraftScope.Provider key={key} value={key}>
    <Currency.Provider value={isCN?'¥':'$'}>
      {tool===defaultCnPlanner ? <SmartDiagnostic rules={cn} draft={cnDraft}/> :
        tool==='cn-owner-company' ? <OwnerCompany rules={cn} draft={cnDraft} scope={scope}/> :
        isCN ? <China key={tool} tool={tool} rules={cn}/> : <USA key={tool+(params.get('state') || '')} tool={tool} rules={us}/>}
    </Currency.Provider>
    </DraftScope.Provider>
    <div className="planner-share">
      <span>输入仅在当前标签页会话内保留。复制链接只含工具和视角，不含金额、身份或计算条件。</span>
      <button className="btn" onClick={copyLink}>复制工具链接</button>
      <span role="status">{copied===href?'链接已复制':copied==='failed'?'请手动复制 '+href:''}</span>
    </div>
  </>
}
