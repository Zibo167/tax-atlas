import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Calculator, Globe2, Landmark, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { comparisons } from './data'
import { assessResidency, withholdingRates, type Ownership, type Treaty } from './engines/crossBorderWizard'
import './crossBorderWizard.css'

const countries: Record<string, string> = {
  CN:'中国', US:'美国', UK:'英国', FR:'法国', DE:'德国', ES:'西班牙', NL:'荷兰', IE:'爱尔兰',
}
const tiers: Record<Ownership, string> = {
  individual:'个人', corpUnder10:'企业 <10%', corp10To24:'企业 10%–24%', corp25Plus:'企业 ≥25%', corp80Plus:'企业 ≥80%',
}
const sources = [...new Set(comparisons.treatyLookup.map(t=>t.source))]
const dayFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits:2 })
const percent = new Intl.NumberFormat('zh-CN', { style:'percent', maximumFractionDigits:2 })

function Days({label,short,value,change}:{
  label:string,short:string,value:number,change:(days:number)=>void
}) {
  const [empty,setEmpty]=useState(false)
  return <label className="wizard-days">{short}
    <span>
      <input type="number" inputMode="numeric" aria-label={label} min="0" max="366" step="1"
        value={empty?'':value} onBlur={()=>setEmpty(false)}
        onChange={e=>{
          setEmpty(e.target.value==='')
          change(Math.min(366,Math.max(0,Math.trunc(Number(e.target.value)))))
        }}/>
      天
    </span>
  </label>
}

function Toggle({label,checked,change}:{label:string,checked:boolean,change:(enabled:boolean)=>void}){
  return <label className="wizard-toggle">{label}
    <input type="checkbox" checked={checked} onChange={e=>change(e.target.checked)}/>
  </label>
}

function Residency() {
  const [input,setInput]=useState({
    chinaDays:190, usDays:120, usPrior:150, usPrior2:90, ukDays:45,
    chinaDomicile:false, f1Exempt:false, ukArriver:false,
  })
  const result=assessResidency(input)
  const bind=<T extends keyof typeof input,>(key:T)=>(value:typeof input[T])=>setInput(prev=>({...prev,[key]:value}))
  return <section className="surface wizard-panel" aria-labelledby="residency-title">
    <h2 id="residency-title"><Globe2 size={21}/>多国税务居民速判</h2>
    <p className="small">国内法初判 · 中美按自然年，英国按 4 月 6 日至次年 4 月 5 日填报。美国仅按实质居留测试（SPT）初判。</p>
    {result.reviewRequired && <div className="wizard-warning" role="alert">
      <TriangleAlert size={18}/><div><strong>中美居民身份冲突 · 协定居民身份待复核</strong>
        <p>中国{input.chinaDomicile ? '有住所' : '境内居住 ' + input.chinaDays + ' 天，已满 183 天'}。美国当年 {input.usDays} 天，已满 31 天，三年加权 {dayFormat.format(result.sptDays)} 天，已满 183 天。两国国内法均初判为居民。</p>
        <p>核对美国公民或绿卡身份、可排除天数和其他例外。若按协定第四条第一款仍属双方居民，依中美税收协定第四条第二款，由双方主管当局协商确定协定居民身份。</p>
        <p>还需核实所得性质与受益所有人资格。冲突未解决前，暂停个人 W-8BEN 表格和股息预提税率建议。</p>
      </div>
    </div>}
    <section className="wizard-country">
      <div className="wizard-row">
        <h3 aria-live="polite"><span>CN</span>{result.chinaResident?'中国居民':'中国非居民'}</h3>
        <Toggle label="中国有住所" checked={input.chinaDomicile} change={bind('chinaDomicile')}/>
      </div>
      <div className="wizard-verdict">
        <Days label="中国停留天数" short="中国境内 · 当年" value={input.chinaDays} change={bind('chinaDays')}/>
        <p>{input.chinaDomicile
          ? '有住所即为居民。住所依据户籍、家庭及经济利益形成的习惯性居住地判断。'
          : result.checkSixYears
            ? '已满 183 天。按 6 年规则，前 6 年中任一年未满 183 天或单次离境超过 30 天，境外支付的境外所得备案后可免税。'
            : '无住所且当年未满 183 天，仅就中国境内所得纳税。境内停留满 24 小时才计 1 天。'}</p>
      </div>
    </section>
    <section className="wizard-country">
      <div className="wizard-row">
        <h3 aria-live="polite"><span>US</span>{result.usResident?'RA · 美国居民':'NRA · 美国非居民'}</h3>
        <Toggle label="F-1 前 5 年豁免" checked={input.f1Exempt} change={bind('f1Exempt')}/>
      </div>
      <div className="wizard-years">
        <Days label="美国当年停留天数" short="美国 · 当年" value={input.usDays} change={bind('usDays')}/>
        <Days label="美国去年停留天数" short="去年 × 1/3" value={input.usPrior} change={bind('usPrior')}/>
        <Days label="美国前年停留天数" short="前年 × 1/6" value={input.usPrior2} change={bind('usPrior2')}/>
      </div>
      <p className="wizard-spt" aria-live="polite">
        <strong>SPT 加权 {dayFormat.format(result.weightedDays)} 天</strong>
        {input.f1Exempt
          ? '假设所填天数均属前 5 个豁免日历年，计入 '+result.sptDays+' 天。请核对 Form 8843。'
          : '当年满 31 天且三年加权满 183 天即通过。'}
      </p>
      {result.capitalGainsWarning && <div className="wizard-warning" role="alert">
        <TriangleAlert size={18}/><div><strong>触发 IRC §871(a)(2) 美股资本利得 30% 风险！</strong>
        <p>当年实际在美满 183 天。若税务住所已迁至美国，美国来源的净资本利得可能按 30% 征税，请核对协定减免。</p></div>
      </div>}
    </section>
    <section className="wizard-country">
      <div className="wizard-row">
        <h3 aria-live="polite"><span>UK</span>{result.ukAutomatic?'英国居民':'需进一步判断'}</h3>
        <Toggle label="英国迁入前连续 10 年非居民" checked={input.ukArriver} change={bind('ukArriver')}/>
      </div>
      <div className="wizard-verdict">
        <Days label="英国停留天数" short="英国 · 本税年" value={input.ukDays} change={bind('ukDays')}/>
        <p aria-live="polite">{result.ukAutomatic
          ? '税年内满 183 天，自动成为英国税务居民。'
          : '未满 183 天，仍需按 SRT 核查住所、工作及与英国的联系。'}
          {input.ukArriver && <strong>{result.checkFig?'':'若经 SRT 确认为英国居民，'}自 2025 年 4 月 6 日起，迁入后首 4 个连续税年可按 4 年 FIG 新制申请合资格境外所得和利得免税。</strong>}
        </p>
      </div>
    </section>
    {!result.reviewRequired && <p role="status" className="small">协定居民身份 · 当前未同时触发中美居民初判。仍需核实公民、绿卡及例外情形，天数不能确定协定归属。</p>}
    <p className="small mt-3">
      <a className="underline" target="_blank" rel="noreferrer" href="https://fgk.chinatax.gov.cn/zcfgk/c100009/c5193028/content.html">个人所得税法第一条</a> ·
      <a className="underline" target="_blank" rel="noreferrer" href="https://www.irs.gov/individuals/international-taxpayers/substantial-presence-test">IRS 实质居留测试</a> ·
      <a className="underline" target="_blank" rel="noreferrer" href="https://www.irs.gov/pub/irs-trty/china.pdf#page=5">中美协定第四、九条</a> ·
      <a className="underline" target="_blank" rel="noreferrer" href="https://www.irs.gov/instructions/iw8ben">IRS 表格适用说明</a>
    </p>
  </section>
}

function RateTable({treaty,ownership}:{treaty:Treaty,ownership:Ownership}) {
  return <div aria-live="polite">
    <table className="wizard-rates" aria-label="法定与协定预提税率对比">
      <thead><tr><th scope="col">所得类型</th><th scope="col">法定</th><th scope="col">协定</th><th scope="col">直降</th></tr></thead>
      <tbody>{withholdingRates(treaty,ownership).map(row=><tr key={row.label}>
        <th scope="row">{row.label}</th>
        <td>{percent.format(row.statutory)}</td>
        <td><strong>{percent.format(row.treatyRate)}</strong></td>
        <td>{row.savingsPoints===0?'持平':<span className="tag">{row.savingsPoints} 个百分点</span>}</td>
      </tr>)}</tbody>
    </table>
    <p className="small">{treaty.source==='US'
      ? '法定栏以美国来源、与在美经营无实际关联的应税收入为基准，未计入组合利息等豁免。'
      : '法定栏统一以中国非居民企业预提税率作比较。个人需另核国内法税率及减免。'}</p>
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
  const [source,setSource]=useState('US')
  const [recipient,setRecipient]=useState('CN')
  const [tier,setTier]=useState<Ownership>('individual')
  const choices=comparisons.treatyLookup.filter(t=>t.source===source)
  const treaty=choices.find(t=>t.recipient===recipient)!
  return <section className="surface wizard-panel" aria-labelledby="treaty-title">
    <h2 id="treaty-title" ref={heading} tabIndex={-1}><Landmark size={21}/>双边协定预提税速查</h2>
    <p className="small">按假设的所得流向、主体和持股比例查询协定上限。请另核协定居民身份和受益所有人资格。</p>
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
    <RateTable treaty={treaty} ownership={tier}/>
    <h3 className="wizard-check-title"><ShieldCheck size={18}/>反滥用合规清单</h3>
    <p className="wizard-warning mb-3"><strong>独立查表示例，未带入上方身份</strong></p>
    <ul className="wizard-checks" key={[source,recipient,tier].join('-')}>
      {treaty.requirements.map(item=><li key={item}>
        <label><input type="checkbox"/>{complianceText(item,tier)}</label>
      </li>)}
    </ul>
    <p className="small">{source==='US' && recipient==='CN' && tier!=='individual'
      ? '中美协定下，企业提高持股比例不会再降低股息预提税率。'
      : treaty.note}</p>
    <div className="wizard-links">
      <Link className="cta" to={'/library?entry='+treaty.articleId}><BookOpen size={16}/>相关百科词条</Link>
      <Link className="cta" to={'/planners?tool='+(treaty.plannerId??'us-nra-ucits')}><Calculator size={16}/>NRA 计算器</Link>
    </div>
  </section>
}

export default function CrossBorderWizard() {
  return <>
    <div className="list-head">
      <span>3 国居民初判　·　{comparisons.treatyLookup.length} 组双边协定</span>
      <Link className="cta" to="/studio?tab=sources">官方来源 <ArrowRight size={15}/></Link>
    </div>
    <div className="wizard-grid"><Residency/><TreatyLookup/></div>
  </>
}
