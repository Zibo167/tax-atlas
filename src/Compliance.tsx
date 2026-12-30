import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  BookOpen, BriefcaseBusiness, CalendarDays, Check, ChevronDown, ClipboardCopy,
  ExternalLink, ListChecks, LockKeyhole, MapPin, Printer, Scale, ShieldCheck, type LucideIcon,
} from 'lucide-react'
import {
  assessCompliance, availableScenarios, dateForYear, defaultJurisdiction, disclaimerHeading,
  disclaimerIntro, identities, jurisdictions, levels, noReliance, normalizeInput, professionalReview,
  regionLabels, regionOf, severityOrder, validDate,
  type AssessmentScope, type ComplianceAssessment, type ComplianceInput, type RiskFinding, type Severity,
} from './engines/complianceEngine'
import { complianceHash, identityGroups, presets, readComplianceParams } from './complianceParams'
import { assessmentContext, copyComplianceReport, findingReferences, printComplianceReport } from './complianceReport'
import { scopeLabels, scopeOf } from './scope'
import './compliance.css'

const years = [[2025,'及以前 · 追溯'],[2026,'新法生效'],[2027,'优惠到期'],[2028,'及以后 · 过渡']] as const

function Disclaimer({banner = false}:{banner?:boolean}) {
  return <aside className={banner ? 'cr-notice cr-banner' : 'cr-notice'} aria-label={disclaimerHeading}>
    <Scale size={19} aria-hidden/>
    <p><strong>{disclaimerHeading}</strong>：{disclaimerIntro}<strong>{professionalReview}</strong>，<strong>{noReliance}</strong>。</p>
  </aside>
}

function Step({number, title, icon:Icon}:{number:string; title:string; icon:LucideIcon}) {
  return <h2 className="cr-step"><span>{number}</span>{title}<Icon size={18} aria-hidden/></h2>
}

function Setup({input, update, draftDate, editDate}:{
  input:AssessmentScope; update:(next:ComplianceInput)=>void; draftDate?:string; editDate:(value:string)=>void
}) {
  const scope = scopeOf('/compliance',new URLSearchParams(useLocation().search))
  const groups = identityGroups(scope)
  const identity = identities.find(i => i.id === input.identity)!
  const crossBorder = regionOf(identity.id) !== regionOf(input.jurisdiction)
  const options = availableScenarios(input)
  const selected = input.scenarios
  return <>
    <div className="cr-examples">
      <strong>快速填入示例</strong>
      {presets.map(({label,input:example}) => <button key={label} onClick={()=>update(example)}>{label}</button>)}
    </div>
    <div className="cr-form">
      <div className="cr-basics">
        <section>
          <Step number="01" title="经营 / 纳税身份" icon={BriefcaseBusiness}/>
          <select aria-label="经营 / 纳税身份" value={identity.id} onChange={event => {
            const next = identities.find(i => i.id === event.target.value)!
            const switchRegion = regionOf(identity.id) !== regionOf(next.id) && regionOf(input.jurisdiction) !== regionOf(next.id)
            update({...input, identity:next.id, jurisdiction:switchRegion ? defaultJurisdiction(next.id) : input.jurisdiction})
          }}>
            {groups.map(group => <optgroup key={group} label={group}>
              {identities.filter(i => i.group === group).map(i => <option key={i.id} value={i.id}>{i.label}</option>)}
            </optgroup>)}
          </select>
          <p className="cr-hint">{identity.detail}</p>
        </section>
        <section>
          <Step number="02" title="所在地" icon={MapPin}/>
          <select aria-label="所在地" value={input.jurisdiction} onChange={event => {
            const next = jurisdictions.find(j => j.id === event.target.value)!
            update({...input,jurisdiction:next.id})
          }}>
            {Object.entries(regionLabels).map(([region,label]) => <optgroup key={region} label={label}>
              {jurisdictions.filter(j => regionOf(j.id) === region).map(j => <option key={j.id} value={j.id}>{j.label}</option>)}
            </optgroup>)}
          </select>
          {crossBorder ? <p className="cr-hint caution" role="status">跨境组合 · 需同时核实两地纳税义务与协定适用条件。</p>
            : <p className="cr-hint">可跨境选择实际经营、工作或居住地。</p>}
        </section>
        <section>
          <Step number="03" title="时间节点" icon={CalendarDays}/>
          <div className="cr-years">
            {years.map(([year,caption]) => <button key={year}
              aria-pressed={Math.min(2028,Math.max(2025,input.taxYear)) === year}
              onClick={()=>update({...input,assessmentDate:dateForYear(year,input.assessmentDate)})}>
              <b>{year}</b><small>{caption}</small>
            </button>)}
          </div>
          <label className="cr-date">精确日期
            <input type="date" min="1000-01-01" max="9999-12-31" value={draftDate ?? input.assessmentDate}
              aria-invalid={draftDate !== undefined} onChange={event=>editDate(event.target.value)}/>
          </label>
          {draftDate !== undefined && <p className="cr-hint caution" role="alert">
            请补全日期或选择上方年份。
          </p>}
        </section>
      </div>
      <section className="cr-behaviors">
        <Step number="04" title="常见涉税行为" icon={ListChecks}/>
        <div className="cr-line">
          <p>可多选，不勾选也能检查法定义务。</p>
          <button disabled={!selected.length} onClick={()=>update({...input,scenarios:[]})}>清空已选（{selected.length}）</button>
        </div>
        <div className="cr-options">
          {options.map(({id,label}) => <label key={id}>
            <input type="checkbox" checked={selected.includes(id)} onChange={event => {
              const scenarios = event.target.checked ? [...selected,id] : selected.filter(s => s !== id)
              update({...input,scenarios})
            }}/>
            {label}
          </label>)}
          {!options.length && <p>此组合暂无额外场景，将核查适用的法定义务。</p>}
        </div>
      </section>
    </div>
  </>
}

function Badge({severity, full=false}:{severity:Severity; full?:boolean}) {
  const level = levels[severity]
  return <span className="cr-badge" data-severity={severity}>{level.light}{full && ' · ' + level.label}</span>
}

function Finding({item, visible, expanded, toggle}:{
  item:RiskFinding; visible:boolean; expanded:boolean; toggle:()=>void
}) {
  const refs = findingReferences(item)
  return <article className={'cr-finding surface' + (visible ? '' : ' cr-filtered')} id={'finding-' + item.id}>
    <h4>
      <button className="cr-toggle" onClick={toggle} aria-expanded={expanded} aria-controls={'detail-' + item.id}>
        <Badge severity={item.severity}/><span>{item.title}</span><ChevronDown size={18}/>
      </button>
    </h4>
    <div className={expanded ? 'cr-detail' : 'cr-detail cr-folded'} id={'detail-' + item.id}>
      <p className="cr-meta">{item.category} · <code>{item.id}</code></p>
      <dl>
        <dt>适用原因</dt><dd>{item.whyItApplies}</dd>
        <dt>法律后果</dt><dd>{item.legalConsequence}</dd>
        <dt>法律依据</dt><dd>{item.legalBasis}</dd>
      </dl>
      <div className="cr-evidence">
        <div>
          <h5>官方参考法律来源</h5>
          {refs.official.map(({label,url}) => <a href={url} target="_blank" rel="noopener noreferrer" key={label}>
            <ExternalLink size={14}/>{label}
          </a>)}
          <h5>站内深度法条词条</h5>
          {refs.articles.map(({label,url}) => <Link key={url} to={url}><BookOpen size={14}/>{label}</Link>)}
        </div>
        <div className="cr-actions">
          <h5>合规整改与留证清单</h5>
          <ul>{item.actionChecklist.map(text => <li key={text}><Check size={15}/>{text}</li>)}</ul>
        </div>
      </div>
    </div>
  </article>
}

function ExportTools({report}:{report:ComplianceAssessment}) {
  const [fallback,setFallback] = useState<string>()
  return <div className="cr-export">
    <p className="share-notice">打印和复制会包含已选身份、地区、期间、场景和核查结果，分享前请确认范围。</p>
    <button className="btn" onClick={printComplianceReport}><Printer size={16}/>打印 / 导出 PDF 底稿</button>
    <button className="btn" onClick={async()=>setFallback(await copyComplianceReport(report))}>
      <ClipboardCopy size={16}/>复制 Markdown 报告
    </button>
    {fallback === '' && <span role="status">已复制完整报告及免责声明</span>}
    {fallback && <label>剪贴板不可用，请全选并复制下方完整报告。
      <textarea readOnly rows={6} value={fallback} onFocus={event=>event.target.select()} aria-label="Markdown 报告"/>
    </label>}
  </div>
}

function Report({report}:{report:ComplianceAssessment}) {
  const [filter,setFilter] = useState<Severity | 'all'>('all')
  const [open,setOpen] = useState([report.findings[0].id])
  const panel = useRef<HTMLElement>(null)
  useEffect(()=>{
    panel.current?.focus({preventScroll:true})
    panel.current?.scrollIntoView?.({block:'start'})
  },[report])
  const visible = report.findings.filter(f => filter === 'all' || f.severity === filter)
  const allOpen = visible.every(f => open.includes(f.id))
  return <section className="cr-report" aria-label="合规风险预判底稿" tabIndex={-1} ref={panel}>
    <Disclaimer/>
    <div className="cr-verdict surface" data-severity={report.overallLevel}>
      <div className="cr-line">
        <h2>合规风险预判底稿</h2><small>TaxAtlas · 规则 v{report.version}</small>
      </div>
      <p className="cr-meta">{report.scopeLabel}</p>
      <p className="cr-meta">{assessmentContext(report)}</p>
      <div className="cr-outcome">
        <Badge severity={report.overallLevel} full/>
        <h3>{report.verdictHeadline}</h3>
      </div>
      <p>{report.verdictSummary}</p>
      <div className="cr-counts">
        {severityOrder.map(s => <span data-severity={s} key={s}>{levels[s].light} <b>{report.counts[s]}</b></span>)}
      </div>
      {!!report.timeWindowAlerts.length && <div className="cr-alerts">
        <h4><CalendarDays size={16}/>时点提醒</h4>
        <ul>{report.timeWindowAlerts.map(f => <li key={f.id}>{f.title}</li>)}</ul>
      </div>}
    </div>
    <ExportTools report={report}/>
    <div className="cr-line cr-tools">
      <h3>逐项核查 · {report.findings.length}</h3>
      <select aria-label="筛选风险等级" value={filter} onChange={event=>{
        const value = severityOrder.find(s => s === event.target.value) ?? 'all'
        setFilter(value)
        const first = report.findings.find(f => value === 'all' || value === f.severity)
        setOpen(first ? [first.id] : [])
      }}>
        <option value="all">全部等级</option>
        {severityOrder.map(s => <option key={s} value={s}>{levels[s].light}（{report.counts[s]}）</option>)}
      </select>
      <button disabled={!visible.length} onClick={()=>setOpen(allOpen ? [] : visible.map(f=>f.id))}>
        {allOpen ? '全部收起' : '全部展开'}
      </button>
    </div>
    {!visible.length && <p className="empty cr-empty">该等级下没有核查项。</p>}
    {report.findings.map(f => <Finding key={f.id} item={f} visible={visible.includes(f)} expanded={open.includes(f.id)}
      toggle={()=>setOpen(open.includes(f.id) ? open.filter(id=>id!==f.id) : [...open,f.id])}/>)}
    <Disclaimer/>
  </section>
}

export default function Compliance() {
  const {search,hash} = useLocation()
  const navigate = useNavigate()
  const scope = scopeOf('/compliance',new URLSearchParams(search))
  const input = readComplianceParams(search,hash)
  const [report,setReport] = useState<ComplianceAssessment>()
  const [draftDate,setDraftDate] = useState<string>()
  const root = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const element = root.current!
    const banner = element.querySelector<HTMLElement>('.cr-banner')!
    const resize = () => element.style.setProperty('--notice-height', banner.offsetHeight + 'px')
    resize()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(resize)
    observer.observe(banner)
    return ()=>observer.disconnect()
  },[])
  function update(next:ComplianceInput) {
    setReport(undefined)
    setDraftDate(undefined)
    navigate({search:scope==='all'?'':'?scope='+scope,hash:complianceHash(normalizeInput(next))},{replace:true})
  }
  function editDate(value:string) {
    if (validDate(value)) update({...input,assessmentDate:value})
    else {
      setReport(undefined)
      setDraftDate(value)
    }
  }
  return <div className="compliance" ref={root}>
    <Disclaimer banner/>
    {scope!=='all' && <p className="scope-hint">{scopeLabels[scope]}优先排列 · 全部 {identities.length} 类身份均可选，请按实际情况确认身份和条件。</p>}
    <div className="cr-setup surface">
      <Setup input={input} update={update} draftDate={draftDate} editDate={editDate}/>
      <div className="cr-confirm">
        <div>
          <strong>仅供参考，任何实践必须经持证专业人士独立判断。</strong>
          <p><LockKeyhole size={14}/>在本机评估，不上传。分享地址会包含所选条件。</p>
        </div>
        <button className="btn primary" disabled={draftDate !== undefined} onClick={()=>setReport(assessCompliance(input))}>
          <ShieldCheck size={19}/>确认“仅供参考”并一键判断合规风险
        </button>
      </div>
    </div>
    {report && complianceHash(report.input) === complianceHash(input) && <Report report={report}/>}
  </div>
}
