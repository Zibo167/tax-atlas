import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Calculator, Globe2, Landmark, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { countries, coverage, coverageNote, directions, withholdingComparison } from './treaties'
import { assessResidency, type Fact, type Ownership, type Treaty } from './engines/crossBorderWizard'
import './crossBorderWizard.css'


const tiers: Record<Ownership, string> = {
  individual:'个人', corpUnder10:'企业 <10%', corp10To24:'企业 10%–24%', corp25Plus:'企业 ≥25%', corp80Plus:'企业 ≥80%',
}
const sources = [...new Set(directions.map(t=>t.source))]
const dayFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits:2 })
const percent = new Intl.NumberFormat('zh-CN', { style:'percent', maximumFractionDigits:2 })

function dayError(value:string, year:number, uk=false) {
  // UK years begin on 6 April, so a leap day falls in the following calendar year.
  const leapYear = uk ? year + 1 : year
  const max = new Date(Date.UTC(leapYear,1,29)).getUTCMonth() === 1 ? 366 : 365
  if (!value.trim()) return '待填写，请输入停留天数。'
  if (!/^\d+$/.test(value.trim())) return '请输入非负整数天数。'
  if (Number(value) > max) return (uk ? year + '/' + (year+1) + ' 税年' : year + ' 年') + '最多 ' + max + ' 天。'
}

function Days({label,short,value,change,error}:{
  label:string,short:string,value:string,change:(days:string)=>void,error?:string
}) {
  const id = useId()
  return <label className="wizard-days">{short}
    <span>
      <input type="text" inputMode="numeric" aria-label={label} value={value}
        aria-invalid={!!error} aria-describedby={error ? id : undefined} onChange={e=>change(e.target.value)}/>
      天
    </span>
    {error && <small id={id} role="alert">{error}</small>}
  </label>
}

function Toggle({label,checked,change}:{label:string,checked:boolean,change:(enabled:boolean)=>void}){
  return <label className="wizard-toggle">{label}
    <input type="checkbox" checked={checked} onChange={e=>change(e.target.checked)}/>
  </label>
}

function Residency() {
  const [year,setYear]=useState(2026)
  const [input,setInput]=useState({
    chinaDays:'190', usDays:'120', usPrior:'150', usPrior2:'90', ukDays:'45',
    chinaDomicile:false, f1Exempt:false, ukArriver:false,
  })
  const [citizen,setCitizen]=useState<Fact>('unknown')
  const [green,setGreen]=useState<Fact>('unknown')
  const [closer,setCloser]=useState(false)
  const [tie,setTie]=useState(false)
  const [start,setStart]=useState('')
  const [end,setEnd]=useState('')
  const invalidDates=[start,end].some(day=>day && !day.startsWith(year+'-')) || !!(start && end && end<start)
  const splitYear=!!(start && start>year+'-01-01' || end && end<year+'-12-31')
  const [exempt,setExempt]=useState<(string|null)[]>([null,null,null])
  const physical=[input.usDays,input.usPrior,input.usPrior2]
  const excluded=physical.map((v,i)=>exempt[i]??v)
  const exclusionErrors=excluded.map((v,i)=>dayError(v,year-i) || (Number(v)>Number(physical[i])?'不能超过该年实际停留天数。':undefined))
  const errors = {
    chinaDays:dayError(input.chinaDays,year), usDays:dayError(input.usDays,year),
    usPrior:dayError(input.usPrior,year-1), usPrior2:dayError(input.usPrior2,year-2),
    ukDays:dayError(input.ukDays,year,true),
  }
  const result=invalidDates || Object.values(errors).some(Boolean) || (input.f1Exempt && exclusionErrors.some(Boolean)) ? null : assessResidency({
    ...input, usCitizen:citizen, greenCard:green, excludedDays:excluded.map(Number),
    closerConnection:closer, tieBreaker:tie, chinaDays:Number(input.chinaDays), usDays:Number(input.usDays),
    usPrior:Number(input.usPrior), usPrior2:Number(input.usPrior2), ukDays:Number(input.ukDays),
  })
  const bind=<T extends keyof typeof input,>(key:T)=>(value:typeof input[T])=>setInput(prev=>({...prev,[key]:value}))
  const days=(key:keyof typeof errors,label:string,short:string)=>
    <Days label={label} short={short} value={input[key]} change={bind(key)} error={errors[key]}/>
  return <section className="surface wizard-panel" aria-labelledby="residency-title">
    <h2 id="residency-title"><Globe2 size={21}/>多国税务居民速判</h2>
    <p className="small">国内法初判 · 中美按自然年，英国按 4 月 6 日至次年 4 月 5 日填报。美国分别核查公民、绿卡与实质居留测试（SPT）。</p>
    <label className="wizard-year">所属纳税年度
      <select value={year} onChange={e=>setYear(Number(e.target.value))}>
        {[2024,2025,2026,2027,2028].map(y=><option key={y}>{y}</option>)}
      </select>
    </label>
    {!result && <p className="wizard-warning" role="status">请修正停留天数或起止日。居民初判、加权计算与协定建议已暂停。</p>}
    {result?.reviewRequired && <div className="wizard-warning" role="alert">
      <TriangleAlert size={18}/><div><strong>中美居民身份冲突 · 协定居民身份待复核</strong>
        <p>中国{input.chinaDomicile ? '有住所' : '境内居住 ' + input.chinaDays + ' 天，已满 183 天'}。{result.byStatus?'美国公民或有效绿卡身份已确认。':<>美国当年 {input.usDays} 天，计入 {result.counted[0]} 天，三年加权 {dayFormat.format(result.sptDays)} 天，已满 183 天。</>}两国国内法均初判为居民。</p>
        <p>核对美国公民或绿卡身份、可排除天数和其他例外。若按协定第四条第一款仍属双方居民，依中美税收协定第四条第二款，由双方主管当局协商确定协定居民身份。</p>
        <p>还需核实所得性质与受益所有人资格。冲突未解决前，暂停个人 W-8BEN 表格和股息预提税率建议。</p>
      </div>
    </div>}
    <section className="wizard-country">
      <div className="wizard-row">
        <h3 aria-live="polite"><span>CN</span>{!result?'中国 · 待核对':result.chinaResident?'中国居民':'中国非居民'}</h3>
        <Toggle label="中国有住所" checked={input.chinaDomicile} change={bind('chinaDomicile')}/>
      </div>
      <div className="wizard-verdict">
        {days('chinaDays','中国停留天数','中国境内 · '+year)}
        {result && <p>{input.chinaDomicile
          ? '有住所即为居民。住所依据户籍、家庭及经济利益形成的习惯性居住地判断。'
          : result.checkSixYears
            ? '已满 183 天。按 6 年规则，前 6 年中任一年未满 183 天或单次离境超过 30 天，境外支付的境外所得备案后可免税。'
            : '无住所且当年未满 183 天，仅就中国境内所得纳税。境内停留满 24 小时才计 1 天。'}</p>}
      </div>
    </section>
    <section className="wizard-country">
      <div className="wizard-row">
        <h3 aria-live="polite"><span>US</span>{!result?'美国 · 待核对':splitYear?'美国 · 分期复核':result.byStatus?'美国税务居民 · 公民或有效绿卡':result.usStatus==='pending'?'美国身份待核实':result.usResident?'RA · 美国居民':'NRA · 美国非居民'}</h3>
        <Toggle label="F-1 前 5 年豁免" checked={input.f1Exempt} change={bind('f1Exempt')}/>
      </div>
      <div className="wizard-row">
        {([['美国公民',citizen,setCitizen],['有效绿卡持有人',green,setGreen]] as const).map(([name,value,set])=>
          <label className="wizard-year" key={name}>{name}<select value={value} onChange={e=>set(e.target.value as Fact)}>
            <option value="unknown">待核实</option><option value="no">否</option><option value="yes">是</option>
          </select></label>)}
      </div>
      <div className="wizard-years">
        {days('usDays','美国当年停留天数','美国 · '+year)}
        {days('usPrior','美国去年停留天数',(year-1)+' × 1/3')}
        {days('usPrior2','美国前年停留天数',(year-2)+' × 1/6')}
      </div>
      {input.f1Exempt && <>
        <p className="small">按年填写合格豁免天数。初值假设全部符合，混合身份年份须剔除不符合的天数，不能整年归零。</p>
        <div className="wizard-years">{excluded.map((v,i)=><Days key={i} short={year-i+' 豁免'} label={year-i+' 年豁免天数'}
          value={v} error={exclusionErrors[i]} change={value=>setExempt(exempt.map((x,j)=>i===j?value:x))}/>)}</div>
      </>}
      {result && <p className="wizard-spt" aria-live="polite">
        <strong>SPT 加权 {dayFormat.format(result.weightedDays)} 天</strong>
        {input.f1Exempt
          ? '（剔除前）。三年分别计入 '+result.counted.join(' / ')+' 天，加权计入 '+dayFormat.format(result.sptDays)+' 天。请核对累计日历年及 Form 8843。'
          : '当年满 31 天且三年加权满 183 天即通过。'}
      </p>}
      {!splitYear && result?.usStatus==='pending' && !result.sptTriggered && <p className="wizard-warning">
        仅按实质居留天数未触发，未排除美国公民或绿卡身份，暂不可定性为 NRA。
        {Number(input.usDays)>0 && <>只有确认非公民、无绿卡且排除其他选择后才可初判为 <span>NRA · 美国非居民</span>。</>}
      </p>}
      <Toggle label="更紧密联系例外（Form 8840）" checked={closer} change={setCloser}/>
      <Toggle label="协定加比规则（Tie-Breaker）" checked={tie} change={setTie}/>
      {result && closer && <p>{result.reviewException?'例外待核，暂不据此改变国内法测试结果。':'未满足一般适用前提。'}
        仅对 SPT 核对当年不足 183 个计入日、全年境外税务住所、更紧密境外联系、无绿卡申请或待批及及时提交 Form 8840。</p>}
      {result?.treatyReview && tie && <p>先核协定双方居民及公民保留条款。中美协定第四条第二款要求主管当局协商，不能自行选择一国。</p>}
      <details>
        <summary>已核美国税务居民起止日（选填）</summary>
        <p>仅记录本年内已核的居民期间，不据总天数推算首末日。跨年时仅填本年部分。</p>
        <label className="wizard-year">本年居民期开始<input type="date" min={year+'-01-01'} max={year+'-12-31'} value={start} onChange={e=>setStart(e.target.value)}/></label>
        <label className="wizard-year">本年居民期结束<input type="date" min={year+'-01-01'} max={year+'-12-31'} value={end} onChange={e=>setEnd(e.target.value)}/></label>
        {invalidDates && <p role="alert">日期须属于所选年度且终日不早于起日。</p>}
      </details>
      {result && splitYear && <p className="wizard-warning">可能为双身份年度。请核对所填期间与身份事实，暂停全年定性，分期核实所得与待遇。</p>}
      <p className="small">居民起止日需另核首次计入日、取得绿卡后的首次在美日及年末或提前终止条件。双身份年度（Dual-Status）需分期申报，标准扣除和合报受限。
        <a href="https://www.irs.gov/individuals/international-taxpayers/residency-starting-and-ending-dates">IRS 起止日</a> · <a href="https://www.irs.gov/individuals/international-taxpayers/closer-connection-exception-to-the-substantial-presence-test">例外条件</a></p>
      {result?.capitalGainsWarning && <div className="wizard-warning" role="alert">
        <TriangleAlert size={18}/><div><strong>触发 IRC §871(a)(2) 美股资本利得 30% 风险！</strong>
        <p>当年实际在美满 183 天。若税务住所已迁至美国，美国来源的净资本利得可能按 30% 征税，请核对协定减免。</p></div>
      </div>}
    </section>
    <section className="wizard-country">
      <div className="wizard-row">
        <h3 aria-live="polite"><span>UK</span>{!result?'英国 · 待核对':result.ukAutomatic?'英国居民':'需进一步判断'}</h3>
        <Toggle label="英国迁入前连续 10 年非居民" checked={input.ukArriver} change={bind('ukArriver')}/>
      </div>
      <div className="wizard-verdict">
        {days('ukDays','英国停留天数','英国 · '+year+'/'+(year+1))}
        {result && <p aria-live="polite">{result.ukAutomatic
          ? '税年内满 183 天，自动成为英国税务居民。'
          : '未满 183 天，仍需按 SRT 核查住所、工作及与英国的联系。'}
          {input.ukArriver && <strong>{result.checkFig?'':'若经 SRT 确认为英国居民，'}自 2025 年 4 月 6 日起，迁入后首 4 个连续税年可按 4 年 FIG 新制申请合资格境外所得和利得免税。</strong>}
        </p>}
      </div>
    </section>
    {result && !result.reviewRequired && !splitYear && <p role="status" className="small">协定居民身份 · 当前未同时触发中美居民初判。仍需核实公民、绿卡及例外情形，天数不能确定协定归属。</p>}
    <p className="small mt-3">
      <a className="underline" target="_blank" rel="noreferrer" href="https://fgk.chinatax.gov.cn/zcfgk/c100009/c5193028/content.html">个人所得税法第一条</a> ·
      <a className="underline" target="_blank" rel="noreferrer" href="https://www.irs.gov/individuals/international-taxpayers/determining-an-individuals-tax-residency-status">IRS 居民身份</a> ·
      <a className="underline" target="_blank" rel="noreferrer" href="https://www.irs.gov/individuals/international-taxpayers/substantial-presence-test">IRS 实质居留测试</a> ·
      <a className="underline" target="_blank" rel="noreferrer" href="https://www.irs.gov/pub/irs-trty/china.pdf#page=5">中美协定第四、九条</a> ·
      <a className="underline" target="_blank" rel="noreferrer" href="https://www.irs.gov/instructions/iw8ben">IRS 表格适用说明</a>
    </p>
  </section>
}

function RateTable({treaty,ownership,year,setYear,comparison}:{
  treaty:Treaty,ownership:Ownership,year:number,setYear:(year:number)=>void,comparison:ReturnType<typeof withholdingComparison>
}) {
  const {domestic,rows}=comparison
  const cn=treaty.source==='CN'
  const bilateral=treaty.recipient===(cn?'US':'CN')
  const person=ownership==='individual'
  return <div aria-live="polite">
    <label className="wizard-year">支付年度<select value={year} onChange={e=>setYear(Number(e.target.value))}>
      {[2025,2026,2027].map(y=><option key={y}>{y}</option>)}
    </select></label>
    <p className="small">条件尚未确认。仅列条款上限与同口径名义差，不代表国内法最终税额或实际减税。</p>
    {!domestic && <p className="wizard-warning">该期国内法与协定版本待核，暂停数值比较。</p>}
    <table className="wizard-rates" aria-label="法定与协定预提税率对比">
      <thead><tr><th scope="col">所得类型</th><th scope="col">国内法基准</th><th scope="col">协定上限</th><th scope="col">名义差</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.label}>
        <th scope="row">{row.label}</th>
        <td>{row.statutory==null?domestic?'分类计税':'待核':percent.format(row.statutory)}</td>
        <td><strong>{row.treatyRate==null?(domestic?'另核':'待核'):percent.format(row.treatyRate)}</strong></td>
        <td>{row.difference==null?'—':row.difference===0?'持平':<span className="tag">{row.difference} 个百分点</span>}</td>
      </tr>)}</tbody>
    </table>
    {domestic && <p className="small">{domestic.authority} · {cn ? person ? <>
      中国非居民个人股息、利息按次全额计税，国债等国内法减免另核。
      {bilateral && '法定 20% → 协定上限 10%（名义降幅 10 个百分点，须满足协定待遇条件）。'}
      特许权使用费按次减除 20% 费用，按月换算税率表三预扣 3%–45%，同项目连续收入按月归集。设备须先区分许可与财产租赁。
      <a href="https://fgk.chinatax.gov.cn/zcfgk/c100009/c5193028/content.html">个税法</a> · <a href="https://fgk.chinatax.gov.cn/zcfgk/c100012/c5194838/content.html">扣缴办法</a></> :
      <a href="https://fgk.chinatax.gov.cn/zcfgk/c100010/c5194417/content.html">中国非居民企业无境内机构场所或所得无实际联系时减按 10%，其他减免另核。</a> :
      <a href="https://www.irs.gov/publications/p515">美国来源、与在美经营无实际关联的应税 FDAP 为基准，组合利息等豁免及单纯设备租金另核。</a>}</p>}
    {domestic && <details><summary>协定条款与待遇条件</summary>
      <p>先核收款人税收居民证明。国内法免税、实际扣缴与居住国抵免须分别核对。以下为条件索引，未确认即不判定享受待遇。</p>
      {comparison.conditions?.map(c=><p key={c.label}><a href={c.url} target="_blank" rel="noreferrer">{c.label}</a> · {c.detail}</p>)}
    </details>}
  </div>
}

// Qualify shorthand in the source checklist where eligibility depends on
// taxpayer status or the ownership structure. Keep the original rates.
function complianceText(item:string,tier:Ownership) {
  if(item.includes('W-8BEN')) return tier==='individual'
    ? 'W-8BEN 适用前提核查 · 外国个人、受益所有人及协定资格。美国公民或美国税务居民通常不适用，特殊情形另核。'
    : '企业作为受益所有人，通常需提交 Form W-8BEN-E 并证明符合协定条件。'
  if(item.includes('Article 20(c)')) return '中美协定 Article 20(c) 仅适用于符合条件的学生等人员，每年最多减免 $5,000 劳务报酬。'
  if(item.includes('重罚30%')) return '核查荷兰实体是否满足 LOB。若协定待遇被拒，股息通常回到 30% 法定预提税率。'
  if(item.includes('PFIC')) return '美国税务居民持有 UCITS 时，应评估 PFIC 税负及 Form 8621 申报义务。'
  if(item.includes('爱尔兰向全球')) return '核实基金注册地、投资人居民身份及分配方式对预提税和遗产税的影响。'
  return item
}

function TreatyLookup() {
  const {hash}=useLocation()
  const heading=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    if(hash==='#treaty-title'){
      heading.current?.focus({preventScroll:true})
      heading.current?.scrollIntoView({block:'start'})
    }
  },[hash])
  const [year,setYear]=useState(2026)
  const [source,setSource]=useState('US')
  const [recipient,setRecipient]=useState('CN')
  const [tier,setTier]=useState<Ownership>('individual')
  const choices=directions.filter(t=>t.source===source)
  const treaty=choices.find(t=>t.recipient===recipient)!
  const comparison=withholdingComparison(treaty,tier,year)
  const personal=tier==='individual'
  const checklist=personal
    ? source==='US' && recipient==='CN' ? treaty.requirements :
      ['核对个人协定居民身份证明与所得性质',source==='US'?'W-8BEN':'确认个人受益所有人资格并留存备查资料']
    : treaty.requirements.filter(item=>!/Article 20\(c\)|遗产税|PFIC/.test(item))
  return <section className="surface wizard-panel" aria-labelledby="treaty-title">
    <h2 id="treaty-title" ref={heading} tabIndex={-1}><Landmark size={21}/>双边协定预提税速查</h2>
    <p className="small">{coverage}。仅代表当前覆盖范围，不涵盖全部中美欧流向。{coverageNote}</p>
    <div className="wizard-route">
      <label>所得来源国<select value={source} onChange={e=>{
        if(e.target.value===recipient) setRecipient(source)
        setSource(e.target.value)
      }}>{sources.map(code=><option key={code} value={code}>{countries[code]}</option>)}</select></label>
      <ArrowRight size={17}/>
      <label>收款方居民国<select value={recipient} onChange={e=>setRecipient(e.target.value)}>
        {choices.map(({recipient:code})=><option key={code} value={code}>{countries[code]}</option>)}
      </select></label>
      <label>主体与持股比例<select value={tier} onChange={e=>setTier(e.target.value as Ownership)}>
        {Object.entries(tiers).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    <p className="wizard-warning mb-3"><strong>独立查表示例，未带入上方身份</strong></p>
    <RateTable comparison={comparison} treaty={treaty} ownership={tier} year={year} setYear={setYear}/>
    <h3 className="wizard-check-title"><ShieldCheck size={18}/>反滥用合规清单 · {personal?'个人适用条件':'企业持股与实体测试'}</h3>
    <p className="wizard-warning mb-3"><strong>独立查表示例，未带入上方身份</strong></p>
    <ul className="wizard-checks" key={[source,recipient,tier,year].join('-')}>
      {(comparison.domestic?checklist:["支付年度尚未核实，请核查当年协定、议定书及国内法。"]).map(item=><li key={item}>
        <label><input type="checkbox"/>{complianceText(item,tier)}</label>
      </li>)}
    </ul>
    {comparison.domestic && <p className="small">{personal ? '按个人身份独立查表。企业持股优惠与实体测试请切换至企业档位查看。' : source==='US' && recipient==='CN'
      ? '中美协定下，企业提高持股比例不会再降低股息预提税率。'
      : treaty.note}</p>}
    <div className="wizard-links">
      <Link className="cta" to={'/library?entry='+treaty.articleId}><BookOpen size={16}/>相关百科词条</Link>
      <Link className="cta" to={'/planners?tool='+(treaty.plannerId??'us-nra-ucits')}><Calculator size={16}/>NRA 计算器</Link>
    </div>
  </section>
}

export default function CrossBorderWizard() {
  return <>
    <div className="list-head">
      <span>3 国居民初判　·　{coverage}</span>
      <Link className="cta" to="/studio?tab=sources">官方来源 <ArrowRight size={15}/></Link>
    </div>
    <div className="wizard-grid"><Residency/><TreatyLookup/></div>
  </>
}
