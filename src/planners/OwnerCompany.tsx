import { usePlannerPeriod } from './plannerPeriod'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Download, Printer, ArrowUpRight } from 'lucide-react'
import { downloadFile, type CnRules } from '../studioModel'
import { scopeLabels, type Scope } from '../scope'
import { ownerPolicy } from '../ownerPolicy'
import { calculateOwner, codes, costLabels, expenses, inclusion, isOwnerInput, migrateOwnerInput, reductionChoices,
  ownerExample, planNames, type Field, type OwnerInput, type OwnerPlan } from '../engines/cnOwnerCompanyEngine'
import { decimal, divide } from '../engines/fen'
import { usePlannerDraft } from './usePlannerDraft'
import { money, ownerReport, ownerSlot } from './ownerReport'
import './owner.css'

type Props = {rules:CnRules; draft:boolean; scope:Scope}
const confirmed = {yes:'按已核实假设',unknown:'待复核'}
const choices = {none:'明确无额外上限', amount:'指定金额', unknown:'未知'}
const sectionNames = ['薪酬与分红','收入与费用','缴费与扣除','资格与主体','现金与分配']

export default function OwnerCompany({rules,draft,scope}:Props) {
  const [input,setInput]=usePlannerDraft(ownerSlot,ownerExample,isOwnerInput,undefined,migrateOwnerInput)
  usePlannerPeriod(/^\d{4}$/.test(input.year)?input.year:'待核')
  const [index,setIndex]=usePlannerDraft(ownerSlot+'-selection',2,v=>typeof v==='number' && Number.isInteger(v) && v>=0 && v<codes.length)
  const [expanded,setExpanded]=useState([0])
  const [cashFirst,setCashFirst]=useState(false)
  const result=calculateOwner(input,rules)
  const ready=result.status==='ready'?result:null
  const report=ready && ownerReport(input,ready,rules,draft,scope==='business' && cashFirst)
  const labels=new Map<Field,string>()
  const change=(key:Field,value:string)=>setInput(prev=>({
    ...prev,[key]:value,...(key==='region'||key==='payment'?{verified:'unknown'}:{}),
  }))
  function field(key:Field,label:string,options?:Record<string,string>) {
    labels.set(key,label)
    const error=result.errors[key]
    const common={id:'owner-'+key,value:input[key],'aria-label':label,'aria-invalid':!!error,
      'aria-describedby':error?'error-'+key:undefined}
    return <label className="owner-field" key={key}><span>{label}</span>
      {options?<select {...common} onChange={event=>change(key,event.target.value)}>
        {Object.entries(options).map(([id,title])=><option key={id} value={id}>{title}</option>)}
      </select>:<input {...common} type="text" autoComplete="off" maxLength={key==='region'?60:20}
        inputMode={key==='region'?'text':'decimal'} onChange={event=>change(key,event.target.value)}/>}
      {error && <strong id={'error-'+key}>{error}</strong>}
    </label>
  }
  function section(id:number,children:ReactNode) {
    const open=expanded.includes(id)
    return <section className="owner-section" key={id}>
      <h3><button aria-expanded={open} aria-controls={'owner-fields-'+id}
        onClick={()=>setExpanded(open?expanded.filter(i=>i!==id):[...expanded,id])}>
        <small>0{id+1}</small>{sectionNames[id]}<span>{open?'−':'+'}</span></button></h3>
      <div className="owner-fields" id={'owner-fields-'+id} hidden={!open}>{children}</div>
    </section>
  }
  const fields=<aside className="surface owner-editor" aria-label="测算输入">
    {section(0,<>
      {field('year','所属年度')}{field('share','股东持股比例（%）')}
      {field('wageA','A 基准税前年薪')}{field('wageB','B 调整后税前年薪')}
      <p>B 沿用 A 分红。C、D 沿用 B 薪酬与缴费。个人缴费已含在年薪中。</p>
      {field('dividendA','A / B 计划毛分红')}{field('dividendC','C 计划毛分红')}{field('dividendD','D 计划毛分红')}
      <button className="owner-link" onClick={()=>setInput({...input,wageB:input.wageA,unitB:input.unitA,
        personalB:input.personalA,unitBaseB:input.unitBaseA,unitRateB:input.unitRateA,
        personalBaseB:input.personalBaseA,personalRateB:input.personalRateA})}>恢复基准薪酬及缴费</button>
    </>)}
    {section(1,<>
      {field('revenue','不含增值税营业收入')}
      <p>请先剔除行间重复，已入账税费仅列一次。逐行核对基准年薪与单位缴费，不含时无需扣回。</p>
      {expenses.map(key=><div key={key} className="owner-row">
        {field(key,costLabels[key])}
        {(['W','E'] as const).map(kind=>{
          const name=`${key}${kind}` as const
          const label=costLabels[key]+(kind==='W'?'内工资':'内单位缴费')
          return <div key={kind}>{field(name,label,inclusion)}
            {input[name]==='part' && field(`${name}Part`,label+'金额')}</div>
        })}
      </div>)}
      {ready && <p>已扣回工资 {money(ready.sumW)}、单位缴费 {money(ready.sumE)}。固定员工部分 {money(ready.rows[1].fixed)}。</p>}
    </>)}
    {section(2,<>
      {field('region','参保缴存地区')}{field('payment','缴费口径',{annual:'全年实缴合计',base:'折算基数 × 比例'})}
      <p>无全国统一比例。请逐期核实各险种及公积金上下限。调薪不自动改变上年基数，分别核对 A、B。基数法仅供已确认年折算基数和综合有效比例的情形，分期取整有差异时请填全年合计。</p>
      {(['A','B'] as const).map(c=><div key={c} className="owner-row">
        {(['unit','personal'] as const).map(side=>{
          const label=c+(side==='unit'?' 单位':' 个人')
          return <div key={side}>{input.payment==='annual'?field(`${side}${c}`,label+'缴费'):
            <>{field(`${side}Base${c}`,label+'年折算基数')}{field(`${side}Rate${c}`,label+'比例（%）')}</>}</div>
        })}
      </div>)}
      {field('verified','当地基数与扣除限额',confirmed)}
      {field('external','其他综合所得收入额')}{field('deductions','其他年度扣除合计')}
      <p>其他扣除含专项附加扣除等，不重复填入年减除费用、本公司个人缴费。超标缴费请先核实并拆分。</p>
    </>)}
    {section(3,<>
      {field('form','股东与主体',{single:'单一自然人有限公司',multi:'多股东公司',other:'其他主体'})}
      {field('territory','居民及经营范围',{mainland:'中国大陆居民',cross:'跨境或非居民'})}
      {field('profits','分配来源',{current:'仅当年新增利润',prior:'含以前年度留存'})}
      {field('job','实际任职及合理发薪',confirmed)}
      <p>确认有真实任职、合理制度、年内实际支付并依法扣缴。税前扣除和利润分配须核实凭证。</p>
      {field('industry','所属行业',{eligible:'非限制和禁止',excluded:'限制或禁止',unknown:'待补充'})}
      {field('people','年度平均从业人数')}{field('assets','年度平均资产总额')}{field('adjustment','纳税调整净额（±）')}
      <p>按季度平均值计全年平均，人数含派遣用工。调整额含税法允许弥补亏损等，调减填负数。</p>
    </>)}
    {section(4,<>
      {field('opening','期初可用现金 F₀')}{field('cashAdjustment','现金净调整 J（±）')}
      <p>J 包括非现金费用、应收应付及其他收支净调整。不确定请留空，确无调整请填 0。</p>
      {field('capital','注册资本')}{field('reserve','累计法定公积金（本年提取前）')}{field('loss','需用当年利润弥补的亏损')}
      {field('reduction','特殊减资弥补亏损后分配限制（公司法第 225 条）',reductionChoices)}
      {field('discretionaryReserve','任意公积金累计额')}
      <p>按各方案核对累计法定公积金（含本年提取）与任意公积金之和是否达到注册资本的 50%。若含本年新提任意公积，请将该笔提取额另计入下方其他不得分配额，避免重复分配。</p>
      <p>逐方案确认其他不得分配额和额外上限。L 已自动计入补亏与法定公积，请勿重复。</p>
      {codes.map(c=><div className="owner-row" key={c}>
        {field(`extra${c}`,c+' 其他不得分配额')}{field(`limit${c}`,c+' 其他上限 H',choices)}
        {input[`limit${c}`]==='amount' && field(`cap${c}`,c+' 指定上限金额')}
      </div>)}
    </>)}
  </aside>
  const active=ready?.plans[index]
  const priority=scope==='business'?['cash','retained','received','total']:['received','cash','retained','total']
  function reset(values:OwnerInput) {
    setInput(values)
    setIndex(2)
    setExpanded([0])
  }
  return <div className="owner">
    <div className="owner-intro">
      <p>中国大陆 · 单一自然人股东持股 100% 的有限公司 · 仅本年度新增利润</p>
      <p>按年填报，金额单位为人民币元。初始值为虚构示例，请逐项替换并确认。{ownerPolicy.version}</p>
      <div className="presets">
        <span>载入示例会替换本工具输入</span>
        <button onClick={()=>reset(ownerExample)}>调薪与分红</button>
        <button onClick={()=>reset({...ownerExample,revenue:'9200000',assets:'61000000',dividendC:'1600000',dividendD:'800000'})}>标准税率企业</button>
      </div>
    </div>
    <div className="owner-layout">
      {fields}
      <div className="owner-output">
        {result.status==='outside' && <div role="alert" className="surface owner-message">
          <h3>超出首版范围，已暂停个性化测算</h3>
          <p>仅支持中国大陆单一居民自然人持股 100% 的有限公司分配当年利润。多股东、跨境及动用历年留存须另行核实。</p>
          <Link to="/library?entry=cn-iit-dividend-capital">查看股息红利解读 →</Link>
        </div>}
        {result.status==='invalid' && <div className="surface owner-message" role="alert">
          <h3>请核对输入，已暂停测算</h3>
          {Object.entries(result.errors).map(([key,error])=><button key={key} onClick={()=>{
            setExpanded(sectionNames.map((_,i)=>i))
            requestAnimationFrame(()=>document.getElementById('owner-'+key)?.focus())
          }}>{labels.get(key as Field)} · {error} →</button>)}
        </div>}
        {report && ready && active && <>
          <div className="owner-heading">
            <h3>{input.year} 年 · 四方案对照</h3>
            <span>{scopeLabels[scope]} · 人民币元</span>
          </div>
          <div className="owner-choices" role="group" aria-label="查看方案">
            {codes.map((c,i)=><button key={c} aria-pressed={i===index} onClick={()=>setIndex(i)}>
              <b>{c}</b> {planNames[c]}</button>)}
          </div>
          <dl className="metrics surface" aria-live="polite">{priority.map(key=>{
            const row=report.comparison.find(r=>r.key===key)!
            const cell=row.cells[index]
            return <div key={key}><dt>{row.label}</dt><dd>{cell.display}</dd><small>{cell.delta}</small></div>
          })}</dl>
          {scope==='business' && <label className="owner-sort">可行方案排序
            <select value={cashFirst?'cash':'received'} onChange={e=>setCashFirst(e.target.value==='cash')}>
              <option value="received">按个人税后实收</option>
              <option value="cash">按企业期末现金</option>
            </select>
          </label>}
          <div className="owner-status" role="status">
            <strong>{report.order}</strong>
            {ready.problems.length>0 && <p>{ready.problems.join(' · ')}</p>}
            {codes.map((c,i)=><p key={c} className={ready.plans[i].feasible?'':'owner-risk'}>{c} {planNames[c]} · {report.states[i]}</p>)}
          </div>
          <div className="surface owner-table" tabIndex={0} role="region" aria-label="四方案金额与基准差额">
            <table><thead><tr><th scope="col">项目 · 元</th>{codes.map((c,i)=>
              <th scope="col" key={c} data-show={i===index}>{c} {planNames[c]}</th>)}</tr></thead>
              <tbody>{report.comparison.map((row,i)=><OwnerRow key={row.key} row={row} index={index}
                group={i===0 || report.comparison[i-1].group!==row.group}/>)}</tbody>
            </table>
          </div>
          <section className="surface tool-chart owner-chart">
            <h3>个人实收与企业留存 · 各自计量</h3>
            <Bars plans={ready.plans}/>
          </section>
          <div className="owner-actions">
            <p>报告包含财务金额、地区、分配计划与风险限制。下载或打印前请确认分享范围。</p>
            <button className="btn primary" onClick={()=>downloadFile('TaxAtlas-owner-'+input.year+'.md',report.markdown)}><Download size={16}/>下载 Markdown 报告</button>
            <button className="btn" onClick={()=>window.print()}><Printer size={16}/>打印 / 导出 PDF</button>
          </div>
          <div className="surface owner-notes">
            <h3>用户输入假设</h3>{report.conditions.map(line=><p key={line}>{line}</p>)}
            <h3>站内与地区测算参数</h3>{report.parameters.map(line=><p key={line}>{line}</p>)}
            <h3>合规防坑盾与法条依据</h3>{report.notes.map(line=><p key={line}>{line}</p>)}
            <h3>官方政策依据</h3>
            {report.basis.map(b=><article key={b.id}>
              <strong>{b.label}</strong><p>{b.detail}</p><p>{b.exclusions}</p>
              {b.source && <><a href={b.source.url} target="_blank" rel="noreferrer">{b.source.docNumber} · 官方原文 <ArrowUpRight size={14}/></a>
                <Link to={'/studio?tab=sources&source='+b.source.id}>工作台记录</Link></>}
              <details><summary>规则编号</summary><small>{b.id}</small></details>
            </article>)}
          </div>
        </>}
      </div>
    </div>
  </div>
}

type Report = ReturnType<typeof ownerReport>
function OwnerRow({row,index,group}:{row:Report['comparison'][number];index:number;group:boolean}) {
  return <>
    {group && <tr className="group-label"><th colSpan={5}>{row.group}</th></tr>}
    <tr data-line={row.key}><th scope="row">{row.label}</th>
      {row.cells.map(({display,delta},i)=><td key={i} data-show={i===index}>{display}<small>{delta}</small></td>)}
    </tr>
  </>
}

function Bars({plans}:{plans:OwnerPlan[]}) {
  const max=plans.reduce((top,p)=>[p.received,p.retained].reduce<bigint>((a,n)=>n!==null && n>a?n:a,top),1n)
  return plans.map(p=><div key={p.code}><b>{p.code}</b>
    {([p.received,p.retained] as const).map((n,i)=><div key={i}>
      <span>{i===0?'个人':'企业'} {n===null?'—':money(n)}</span>
      <i style={{width:n!==null && n>0n?decimal(divide(n*10000n,max))+'%':'0'}}/>
    </div>)}
  </div>)
}
