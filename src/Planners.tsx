import { Link, useSearchParams } from 'react-router-dom'
import { lazy } from 'react'
import { LockKeyhole } from 'lucide-react'
import { useData } from './data'
import { defaultCnPlanner, plannerNames } from './catalog'
import { Currency } from './planners/format'
import './planners/planner.css'

const SmartDiagnostic = lazy(()=>import('./planners/SmartDiagnostic').then(m=>({default:m.SmartDiagnostic})))
const China = lazy(()=>import('./planners/China'))
const USA = lazy(()=>import('./planners/USA'))

export default function Planners() {
  const [params] = useSearchParams()
  const requested=params.get('tool') ?? ''
  const tool = Object.hasOwn(plannerNames,requested)?requested:defaultCnPlanner
  const isCN = tool.startsWith('cn-')
  const {cn,us,cnDraft,usDraft} = useData()
  const rules = isCN ? cn : us
  const draft = isCN ? cnDraft : usDraft
  return <>
    <div className="privacy flex items-start gap-2"><LockKeyhole size={16} className="mt-1 shrink-0"/>纯浏览器本地计算，绝不上传您的收入与资产数据；所有方案严格基于现行公开法规，仅作测算与学习参考。</div>
    <div className="suites">
      <Link data-on={isCN} to={'?tool='+defaultCnPlanner}><span>CN</span> 中国个人全覆盖</Link>
      <Link data-on={!isCN} to="?tool=us-invest-tax"><span>US</span> 美国投资专项</Link>
    </div>
    <nav aria-label="选择计算工具" className="tab-row">
      {Object.entries(plannerNames).filter(([id])=>id.slice(0,2)===tool.slice(0,2)).map(([id,name])=>
        <Link key={id} to={'?tool='+id} aria-current={id===tool?'page':undefined}>{name}</Link>)}
    </nav>
    <div className="tool-name flex items-center flex-wrap gap-3">
      <h2>{plannerNames[tool]}</h2>
      <Link className={'tag '+(draft?'caution':'')} to={'/studio?tab=rules&region='+(isCN?'cn':'us')}>{draft?'本地草稿':'规则版本'} · {rules.jurisdiction} {rules.version}</Link>
    </div>
    <Currency.Provider value={isCN?'¥':'$'}>
      {tool===defaultCnPlanner ? <SmartDiagnostic rules={cn} draft={cnDraft}/> :
        isCN ? <China key={tool} tool={tool} rules={cn}/> : <USA key={tool} tool={tool} rules={us}/>}
    </Currency.Provider>
  </>
}
