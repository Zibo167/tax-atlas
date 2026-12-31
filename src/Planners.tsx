import Applicability from './planners/Applicability'
import { PeriodContext } from './planners/plannerPeriod'
import EvidenceOverview from './EvidenceOverview'
import RuleControls from './RuleControls'
import { cnRule, diagnosticKeys, draftLabel, ruleNotices } from './engines/ruleResolver'
import PlannerSources from './planners/PlannerSources'
import { releaseLabel } from './releaseInfo'
import { ruleVersion } from './studioModel'
import { Link, useSearchParams } from 'react-router-dom'
import ScopeBar from './ScopeBar'
import { scopeOf, scoped } from './scope'
import { DraftWarning, DraftScope, plannerKey, SimulationNotice } from './planners/usePlannerDraft'
import { lazy, useCallback, useState } from 'react'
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
  { id:'cn', name:'中国个人与企业', first:defaultCnPlanner },
  { id:'us', name:'美国投资专项', first:'us-invest-tax' },
].map(suite=>({...suite, tools:Object.entries(plannerNames).filter(([id])=>id.startsWith(suite.id+'-'))}))

export default function Planners() {
  const [params,setParams] = useSearchParams()
  const scope = scopeOf('/planners',params)
  const [period,setPeriod]=useState<{tool:string;year:string}>()
  const [warningKey,warn]=useState('')
  const [copied,setCopied] = useState('')
  const {cn,us,cnDraft,usDraft,entries} = useData()
  const tool = params.get('tool') || defaultCnPlanner
  const publishYear=useCallback((year:string)=>setPeriod({tool,year}),[tool])
  if (!Object.hasOwn(plannerNames,tool)) return <section className="surface missing-tool">
    <h1>未找到该测算工具（{tool}）</h1>
    <p>请核对链接，或从以下 {plannerCount} 个工具中选择。</p>
    <nav aria-label="全部测算工具">
      {Object.entries(plannerNames).map(([id,name])=>
        <Link key={id} className="btn" to={scoped('/planners?tool='+id,scope)}>{name}</Link>)}
    </nav>
    <Link className="btn primary" to={scope==='all' ? '/' : '/'+scope}>返回{scope==='all' ? '首页' : '专区'}</Link>
  </section>
  const isCN = tool.startsWith('cn-')
  const rules = isCN ? cn : us
  const draft = isCN ? cnDraft : usDraft
  const group = tool === 'us-equity-comp' ? (params.get('mode') === 'iso' ? 'federal.amt' : 'federal.equityComp') : ''
  const studio = '/studio?tab=rules&region=' + (isCN ? 'cn' : 'us') + (group ? '&group=' + group : '')
  const href = scoped('/planners?tool='+tool,scope)
  const key = plannerKey(tool,rules)
  const affected: Record<string, string[]> = {
    'cn-salary-bonus': ['exp-cn-bonus'], 'cn-entity-switch': ['exp-cn-indbiz', 'exp-cn-slpe'],
    'cn-smart-diagnostic': diagnosticKeys,
  }
  const keys = affected[tool] ?? []
  const paused = keys.some(key => cnRule(cn, key).status === 'pending_review')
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
    <Applicability tool={tool} year={rules.taxYear} paused={paused} draft={draft}
      simulation={isCN && cn.simulationMode==='assume_extension'} period={period?.tool===tool ? period.year : undefined}/>
    <RuleControls region={isCN ? 'cn' : 'us'}/>
    {(paused || tool !== defaultCnPlanner) && ruleNotices(cn, keys).map(line =>
      <p role="status" className="rule-alert" key={line}>{line}</p>)}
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
    {warningKey===key && <p className="rule-alert" role="alert">部分会话草稿无效或存储不可用，原记录未覆盖。请核对输入，本次更改可能仅在当前页面有效。</p>}
    <DraftWarning.Provider value={warn}>
    <PeriodContext.Provider value={publishYear}>
    <DraftScope.Provider key={key} value={key}>
    <SimulationNotice.Provider value={isCN && cn.simulationMode === 'assume_extension' ? draftLabel : ''}>
    <Currency.Provider value={isCN?'¥':'$'}>
      {paused ? null : tool===defaultCnPlanner ? <SmartDiagnostic rules={cn} draft={cnDraft}/> :
        tool==='cn-owner-company' ? <OwnerCompany rules={cn} draft={cnDraft} scope={scope}/> :
        isCN ? <China key={tool} tool={tool} rules={cn}/> : <USA key={tool+(params.get('state') || '')} tool={tool} rules={us}/>}
    </Currency.Provider>
    </SimulationNotice.Provider>
    </DraftScope.Provider>
    </PeriodContext.Provider>
    </DraftWarning.Provider>
    <p className="small">{releaseLabel} · 初始预设为示例数据，请核对当前输入</p>
    <EvidenceOverview/>
    {tool!=='cn-owner-company' && <PlannerSources tool={tool} year={rules.taxYear}/>}
    <div className="planner-share">
      <span>输入仅在当前标签页会话内保留。复制链接只含工具和视角，不含金额、身份或计算条件。请勿将真实个人敏感税号或财务隐私写入可分享链接。</span>
      <button className="btn" onClick={copyLink}>复制工具链接</button>
      <span role="status">{copied===href?'链接已复制':copied==='failed'?'请手动复制 '+href:''}</span>
    </div>
  </>
}
