import { releaseInfo, releaseLabel } from './releaseInfo'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  BookOpen, BriefcaseBusiness, CalendarDays, Check, ChevronDown, ClipboardCopy,
  ExternalLink, ListChecks, LockKeyhole, MapPin, Printer, Scale, ShieldCheck, type LucideIcon,
} from 'lucide-react'
import {
  assessCompliance, availableScenarios, dateForYear, defaultJurisdiction, disclaimerHeading,
  disclaimerIntro, identities, jurisdictions, levels, noReliance, normalizeInput, professionalReview,
  coverageNotice, progressSummary, regionLabels, regionOf, reviewKeys, reviewLabels, roleKeys, siteRoles, severityOrder, validDate, type ReviewState,
  type AssessmentScope, type ComplianceAssessment, type ComplianceInput, type RiskFinding, type Severity,
} from './engines/complianceEngine'
import {
  complianceHash, hasComplianceParams, identityGroups, loadComplianceDraft, presets,
  readComplianceParams, saveComplianceDraft, unreadableComplianceDraft,
} from './complianceParams'
import { assessmentContext, copyComplianceReport, findingReferences, printComplianceReport } from './complianceReport'
import { scoped, scopeLabels, scopeOf, type Scope } from './scope'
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
  input:AssessmentScope; update:(next:ComplianceInput,incompleteDate?:boolean)=>void; draftDate?:string; editDate:(value:string)=>void
}) {
  const scope = scopeOf('/compliance',new URLSearchParams(useLocation().search))
  const groups = identityGroups(scope)
  const identity = identities.find(i => i.id === input.identity)!
  const crossBorder = [input.jurisdiction,...Object.values(input.sites)].some(j=>regionOf(identity.id)!==regionOf(j))
  const options = availableScenarios(input)
  const selected = input.scenarios
  const change = (patch:Partial<ComplianceInput>) => update({...input,...patch},draftDate !== undefined)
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
            change({identity:next.id, sites:{}, negative:[], jurisdiction:switchRegion ? defaultJurisdiction(next.id) : input.jurisdiction})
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
            change({jurisdiction:next.id,negative:[]})
          }}>
            {Object.entries(regionLabels).map(([region,label]) => <optgroup key={region} label={label}>
              {jurisdictions.filter(j => regionOf(j.id) === region).map(j => <option key={j.id} value={j.id}>{j.label}</option>)}
            </optgroup>)}
          </select>
          <details className="cr-sites" open={Object.keys(input.sites).length>0 || undefined}>
            <summary>注册地 / 实际经营地 / 税务居民地</summary>
            {roleKeys.map(k=><label key={k}>{siteRoles[k]}
              <select aria-label={siteRoles[k]} value={input.sites[k]??''} onChange={e=>change({sites:{...input.sites,[k]:e.target.value},negative:[]})}>
                <option value="">未填</option>
                {jurisdictions.map(j=><option key={j.id} value={j.id}>{j.label}</option>)}
              </select></label>)}
            <p>按所在地及已填辖区合并提示，重复规则只列一次。各地实际申报义务另核。</p>
          </details>
          {crossBorder ? <p className="cr-hint caution" role="status">跨境组合 · 需同时核实两地纳税义务与协定适用条件。</p>
            : <p className="cr-hint">可跨境选择实际经营、工作或居住地。</p>}
        </section>
        <section>
          <Step number="03" title="时间节点" icon={CalendarDays}/>
          <div className="cr-years">
            {years.map(([year,caption]) => <button key={year}
              aria-pressed={Math.min(2028,Math.max(2025,input.taxYear)) === year}
              onClick={()=>update({...input,taxYear:year,assessmentDate:dateForYear(year,input.assessmentDate)})}>
              <b>{year}</b><small>{caption}</small>
            </button>)}
          </div>
          <p className="cr-hint">资料验证截止日 {releaseInfo.reviewed} · 所属年度 {input.taxYear}</p>
          <label className="cr-date">评估基准日
            <input aria-label="精确日期" title="评估基准日" type="date" min="1000-01-01" max="9999-12-31" value={draftDate ?? input.assessmentDate}
              aria-invalid={draftDate !== undefined} onChange={event=>editDate(event.target.value)}/>
          </label>
          {coverageNotice(input) && <p className="cr-hint caution">{coverageNotice(input)}</p>}
          {draftDate !== undefined && <p className="cr-hint caution" role="alert">
            请补全日期或选择上方年份。
          </p>}
        </section>
      </div>
      <section className="cr-behaviors">
        <Step number="04" title="常见涉税行为" icon={ListChecks}/>
        <div className="cr-line">
          <p>勾选表示有此行为，未勾选表示尚未回答。可单独确认“否”。</p>
          <button disabled={!selected.length && !input.negative.length} onClick={()=>change({scenarios:[],negative:[]})}>清空已选（{selected.length}）</button>
        </div>
        <div className="cr-options">
          {options.map(({id,label}) => <div className="cr-choice" key={id}><label>
            <input type="checkbox" checked={selected.includes(id)} onChange={event => {
              const scenarios = event.target.checked ? [...selected,id] : selected.filter(s => s !== id)
              change({scenarios,negative:input.negative.filter(key=>key!==id)})
            }}/>
            {label}
          </label>
            <button type="button" aria-pressed={input.negative.includes(id)} aria-label={'明确否 · '+label}
              onClick={()=>change({scenarios:selected.filter(key=>key!==id),negative:input.negative.includes(id)
                ? input.negative.filter(key=>key!==id) : [...input.negative,id]})}>{input.negative.includes(id)?'已确认否':'否'}</button>
          </div>)}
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

function Finding({item, visible, expanded, toggle, review, mark}:{
  review:ReviewState; mark:(state:ReviewState)=>void
  item:RiskFinding; visible:boolean; expanded:boolean; toggle:()=>void
}) {
  const refs = findingReferences(item)
  return <article className={'cr-finding surface' + (visible ? '' : ' cr-filtered')} id={'finding-' + item.id}>
    <h4>
      <button className="cr-toggle" onClick={toggle} aria-expanded={expanded} aria-controls={'detail-' + item.id}>
        <Badge severity={item.severity}/><span>{item.title}</span><ChevronDown size={18}/>
      </button>
    </h4>
    <div className="cr-progress">
      <label>核查进度 <select aria-label={'核查进度 · '+item.title} value={review} onChange={e=>mark(e.target.value as ReviewState)}>
        {reviewKeys.map(k=><option key={k} value={k}>{reviewLabels[k]}</option>)}
      </select></label>
      <span>核查进度 · {reviewLabels[review]}</span>
    </div>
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

function Report({report:initial,save}:{report:ComplianceAssessment;save:(input:AssessmentScope)=>void}) {
  const [report,setReport]=useState(initial)
  function mark(id:string,state:ReviewState) {
    const next=assessCompliance({...report.input,reviews:{...report.input.reviews,[id]:state}})
    setReport(next)
    save(next.input)
  }
  const [filter,setFilter] = useState<Severity | 'all'>('all')
  const [open,setOpen] = useState([report.findings[0].id])
  const panel = useRef<HTMLElement>(null)
  useEffect(()=>{
    panel.current?.focus({preventScroll:true})
    panel.current?.scrollIntoView?.({block:'start'})
  },[initial])
  const visible = report.findings.filter(f => filter === 'all' || f.severity === filter)
  const allOpen = visible.every(f => open.includes(f.id))
  return <section className="cr-report" aria-label="合规风险预判底稿" tabIndex={-1} ref={panel}>
    <Disclaimer/>
    <div className="cr-verdict surface" data-severity={report.overallLevel}>
      <div className="cr-line">
        <h2>合规风险预判底稿</h2><small>TaxAtlas · {releaseLabel} · 规则 v{report.version}</small>
      </div>
      <p className="cr-meta">{report.scopeLabel}</p>
      <p className="cr-meta">{assessmentContext(report)}</p>
      <p>明确否 · {report.negativeLabels.join('、') || '无'}。未回答 {report.unanswered} 项。</p>
      {report.coverage && <p className="rule-alert">{report.coverage}</p>}
      <div className="cr-outcome">
        <Badge severity={report.overallLevel} full/>
        <h3>{report.verdictHeadline}</h3>
      </div>
      <p>{report.verdictSummary}</p>
      <div className="cr-counts">
        {severityOrder.map(s => <span data-severity={s} key={s}>{levels[s].light} <b>{report.counts[s]}</b></span>)}
      </div>
      <p className="cr-progress-summary">{progressSummary(report)}</p>
      <p>核查进度仅为本人记录，不抵销风险提示。更改评估条件后需重新核查。</p>
      {!!report.timeWindowAlerts.length && <div className="cr-alerts">
        <h4><CalendarDays size={16}/>时点提醒</h4>
        <ul>{report.timeWindowAlerts.map(f => <li key={f.id}>{f.title}</li>)}</ul>
      </div>}
    </div>
    <ExportTools key={JSON.stringify(report.input.reviews)} report={report}/>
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
      review={report.input.reviews[f.id]??'unknown'} mark={state=>mark(f.id,state)}
      toggle={()=>setOpen(open.includes(f.id) ? open.filter(id=>id!==f.id) : [...open,f.id])}/>)}
    <Disclaimer/>
  </section>
}

function ShareLinks({input, scope, disabled}:{input:AssessmentScope; scope:Scope; disabled:boolean}) {
  const [preview,setPreview] = useState(false)
  const [copying,setCopying] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const [message,setMessage] = useState('')
  const [fallback,setFallback] = useState('')
  async function copy(conditions:boolean) {
    const base = new URL(scoped('/compliance',scope),window.location.origin)
    if (conditions) base.hash = complianceHash(input)
    setCopying(true)
    setMessage('')
    setFallback('')
    try {
      await navigator.clipboard.writeText(base.href)
      setMessage(conditions ? '已复制含条件的链接，请谨慎分享。' : '已复制工具链接，未包含自查条件。')
    } catch { setFallback(base.href) }
    finally {
      setCopying(false)
      setPreview(false)
      if (conditions) trigger.current?.focus()
    }
  }
  return <section className="cr-share" aria-label="分享自查工具">
    <p className="share-notice">请勿将真实个人敏感税号或财务隐私写入可分享链接。明确否与凭证核查进度不进入链接。</p>
    <div className="cr-line">
      <button className="btn" disabled={copying} onClick={()=>copy(false)}>复制工具链接</button>
      <button className="btn" ref={trigger} disabled={disabled} aria-expanded={preview} onClick={()=>{
        if (copying) return
        setMessage('')
        setFallback('')
        setPreview(true)
      }}>生成含条件的链接</button>
    </div>
    {preview && <section className="cr-preview" aria-label="核对分享条件">
      <strong>以下信息将写入网址，任何获得链接的人都能看到。请确认分享范围。</strong>
      <ul>
        {scope !== 'all' && <li>专区（scope）　{scopeLabels[scope]}（{scope}）</li>}
        <li>身份（identity）　{identities.find(i=>i.id===input.identity)!.label}（{input.identity}）</li>
        <li>所在地（jurisdiction）　{jurisdictions.find(j=>j.id===input.jurisdiction)!.label}（{input.jurisdiction}）</li>
        {roleKeys.map(k=>input.sites[k] && <li key={k}>{siteRoles[k]}（{k}） {jurisdictions.find(j=>j.id===input.sites[k])?.label}（{input.sites[k]}）</li>)}
        <li>年度（year）　{input.taxYear}</li>
        <li>精确日期（date）　{input.assessmentDate}</li>
        {availableScenarios(input).filter(s=>input.scenarios.includes(s.id)).map(s=>
          <li key={s.id}>场景（scenarios）　{s.label}（{s.id}）</li>)}
        {!input.scenarios.length && <li>未勾选场景，链接不含场景字段。</li>}
      </ul>
      <div className="cr-line">
        <button className="btn primary" disabled={copying} onClick={()=>copy(true)}>确认生成并复制</button>
        <button className="btn" disabled={copying} onClick={()=>{
          setPreview(false)
          trigger.current?.focus()
        }}>取消</button>
      </div>
    </section>}
    {message && <p role="status">{message}</p>}
    {fallback && <label>剪贴板不可用，请手动复制链接
      <input value={fallback} readOnly onFocus={e=>e.target.select()}/>
    </label>}
  </section>
}

export default function Compliance() {
  const route = useLocation()
  const {search,hash} = route
  const navigate = useNavigate()
  const scope = scopeOf('/compliance',new URLSearchParams(search))
  const linked = hasComplianceParams(search,hash)
  const [draft,setDraft] = useState(loadComplianceDraft)
  const input = !linked && draft ? draft.input : readComplianceParams(search,hash)
  const draftDate = !linked && draft?.incompleteDate ? '' : undefined
  // A browser fragment navigation can reuse a history key. Consent is per visit.
  const [report,setReport] = useState<{route:typeof route; value:ComplianceAssessment}>()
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
  function update(next?:ComplianceInput, incompleteDate=false) {
    const nextDraft = next && {input:normalizeInput({...next,reviews:{}}), incompleteDate}
    setReport(undefined)
    setDraft(nextDraft)
    saveComplianceDraft(nextDraft)
    if (linked) navigate(scoped('/compliance',scope),{replace:true})
  }
  function editDate(value:string) {
    if (validDate(value)) update({...input,taxYear:Number(value.slice(0,4)),assessmentDate:value})
    else update(input,true)
  }
  return <div className="compliance" ref={root}>
    <Disclaimer banner/>
    {scope!=='all' && <p className="scope-hint">{scopeLabels[scope]}优先排列 · 全部 {identities.length} 类身份均可选，请按实际情况确认身份和条件。</p>}
    <div className="cr-setup surface">
      {unreadableComplianceDraft() && <p role="alert">会话草稿无法读取，原记录未覆盖。新输入仅在当前页有效。</p>}
      {(linked || draft) && <div className="cr-line cr-draft">
        <p role="status">{linked
          ? '已从网址读取自查条件，直接分享当前地址会公开这些信息。修改条件后将自动移出网址。'
          : '草稿仅保留在当前标签页。普通工具链接不含自查条件。'}</p>
        <button onClick={()=>update()}>{linked ? '一键清空并移出网址' : '清空自查草稿'}</button>
      </div>}
      <Setup input={input} update={update} draftDate={draftDate} editDate={editDate}/>
      <ShareLinks key={JSON.stringify([route.key,linked,input,draftDate])} input={input} scope={scope} disabled={draftDate !== undefined}/>
      <div className="cr-confirm">
        <div>
          <strong>仅供参考，任何实践必须经持证专业人士独立判断。</strong>
          <p><LockKeyhole size={14}/>本机评估，草稿仅保留在当前标签页。分享条件前请先核对。</p>
        </div>
        <button className="btn primary" disabled={draftDate !== undefined} onClick={()=>setReport({route,value:assessCompliance(input)})}>
          <ShieldCheck size={19}/>确认“仅供参考”并一键判断合规风险
        </button>
      </div>
    </div>
    {report?.route === route && <Report report={report.value} save={updated=>{
      if (linked) return
      const next={input:updated,incompleteDate:false}
      setDraft(next)
      saveComplianceDraft(next)
    }}/>}
  </div>
}
