import { draftLabel } from '../engines/ruleResolver'
import { usePlannerDraft } from './usePlannerDraft'
import { isInput } from './smartInputValidation'
import { useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, BookOpen, ChevronDown, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import type { CnRules } from '../data'
import { smartDiagnostic, type SmartAssessment, type SmartDiagnosticInput } from '../engines/cnSmartDiagnosticEngine'
import { money, pct } from './format'
import { smartPresets } from './smartPresets'
import { SmartInputs } from './SmartInputs'
import { houseSummary, businessVatSummary, comparisonSummary, cashBasis, effect, fmt, risks, tiers, type SmartReport as Report } from './smartReport'
import { ReportFooter, ReportHeader, ReportTable, ReportTools } from './SmartReportTools'
import './smart.css'
import './smartReport.css'

const article = '/library?entry=cn-iit-company-car-house-planning'
type SummaryProps = { r: Report, rules: CnRules }
type Rows = [string, number, number][]

function Summary({ r }: { r: SmartAssessment }) {
  const { baseline, best, saving, rateDrop } = r
  return <section className="surface smart-summary" aria-live="polite">
    <div className="smart-banner">
      <h3>{tiers[r.tier]}<span>{r.priority === 'net' ? '现金优先' : '最低税负'} {best.id} · {best.name}</span></h3>
      <p>{r.household > r.gross ? '家庭' : '个人'}综合税率{saving > 0
        ? <>从 {pct(baseline.rate)} 降至 {pct(best.rate)}，较未优化参照 A 减税 {fmt(saving)}。</>
        : <>为 {pct(best.rate)}，按当前优先项排序。</>}</p>
      <div className="smart-tier" aria-hidden="true">{Object.keys(tiers).map((key, i, keys) =>
        <i key={key} data-active={i <= keys.indexOf(r.tier)}/>)}</div>
    </div>
    <dl className="metrics">
      <div><dt>未优化参照 A 税负</dt><dd>{fmt(baseline.tax)}</dd></div>
      <div><dt>方案税负</dt><dd>{fmt(best.tax)}</dd></div>
      <div><dt>{saving < 0 ? '税负增加' : '预计合法节税'}</dt><dd>{fmt(Math.abs(saving))}</dd></div>
      <div><dt>{rateDrop < 0 ? '综合税率升幅' : '综合税率降幅'}</dt><dd>{pct(Math.abs(rateDrop)).slice(0, -1)}<small> 个百分点</small></dd></div>
    </dl>
  </section>
}

function Measure({ r, metric }: { r: SmartAssessment, metric: 'tax' | 'net' }) {
  const data = r.order.map(i => ({ value: r.plans[i]?.[metric] ?? null, id: 'ABCD'[i] }))
  const values = data.map(row => row.value ?? 0)
  return <div className={'smart-measure ' + metric}>
    <h4>{metric === 'tax' ? '总税负' : '净可支配现金'}</h4>
    <div className="smart-bars">
      <ResponsiveContainer width="100%" height={224} initialDimension={{ width: 220, height: 224 }}>
        <BarChart layout="vertical" data={data} margin={{ left: 0, top: 0, right: 0, bottom: 0 }}>
          <YAxis dataKey="id" type="category" hide/>
          <XAxis type="number" hide domain={[Math.min(0, ...values), Math.max(0, ...values)]}/>
          <Bar dataKey="value" name={metric === 'tax' ? '总税负' : '净可支配现金'}
            fill="currentColor" background={{ fill: 'var(--soft)', radius: 3 }}
            barSize={8} radius={3} isAnimationActive={false}/>
        </BarChart>
      </ResponsiveContainer>
    </div>
    {data.map(row => <div key={row.id} className="smart-value">{row.value === null
      ? <span>不适用</span> : fmt(row.value)}</div>)}
  </div>
}

function Comparison({ r, rules }: SummaryProps) {
  const [open, setOpen] = useState(false)
  const { company, sole, personal, best } = r
  const vat = rules.smallScaleVat
  const cit = rules.smallLowProfitEnterprise
  return <section className="surface tool-chart smart-chart">
    <div className="smart-heading"><h3>四方案对比{rules.simulationMode === 'assume_extension' && ' · ' + draftLabel}</h3><span>人民币 · 元 / 年</span></div>
    <ReportTable r={r}/>
    <div className="smart-plot">
      <div className="smart-names"><h4>方案</h4>
        {r.order.map(i => <div key={i} data-best={best.id === 'ABCD'[i]}>
            <b>{'ABCD'[i]}</b>{r.plans[i]?.name ?? (i === 2 ? '个体户组合' : '公司薪红组合')}
          </div>)}
      </div>
      <Measure r={r} metric="tax"/><Measure r={r} metric="net"/>
    </div>
    {r.companyReason && <p className="smart-ineligible">{r.soleReason ? 'C / D ' : 'D '}{r.companyReason}</p>}
    {best.net < r.baseline.net && <p className="smart-cash">缴存、保费或维护费会占用现金。最低税负方案比未优化参照 A 少 {fmt(r.baseline.net - best.net)} 可支配现金。</p>}
    {best.maintenance > 0 && best.maintenance > r.optimized.tax - best.tax && <p className="smart-ineligible">与 B 相比，节税额不足以覆盖年维护费，不建议仅为节税改变经营身份。</p>}
    {r.tier === 'low' && personal.marginalRate <= rules.personalPension.withdrawalTaxRate &&
      <p className="smart-ineligible">个人养老金没有净税收收益，建议优先核对专项附加扣除。</p>}
    <div className="smart-notes">
      <button type="button" aria-controls="smart-tax-details" aria-expanded={open} onClick={() => setOpen(!open)}>
        查看税额明细与现金流口径<ChevronDown size={16}/>
      </button>
      <div id="smart-tax-details">
        <h4 className="report-print">税额明细与现金流口径</h4>
        <p><strong>A · 未优化假设参照</strong>　工资与奖金合并，劳务收入按 {pct(1 - rules.laborRemunerationPrepayment.percentDeductionRate)} 并入。本人应纳税所得额 {fmt(r.taxable)}。</p>
        <p><strong>B · 个人法定抵扣</strong>　专项附加扣除 {fmt(r.deductions.special)}，其中配偶申报 {fmt(personal.deductionB)}。
          本人综合所得税 {fmt(personal.salaryTax)}，奖金税 {fmt(personal.separateTax)}，配偶个税 {fmt(personal.spouseTax)}。新增缴存及保费 {fmt(personal.extraPayments)}。</p>
        {sole && <p><strong>C · 个体户组合</strong>　经营应税所得 {fmt(sole.taxable)}，经营个税 {fmt(sole.iit)}，已减免 {fmt(sole.relief)}。工资及奖金税 {fmt(sole.personal.salaryTax + sole.personal.separateTax)}，配偶个税 {fmt(sole.personal.spouseTax)}。</p>}
        {company && <p><strong>D · 公司薪红组合</strong>　公司支付薪酬 {fmt(company.pay)}，含主业的工资 {fmt(company.personal.salary)}，年终奖 {fmt(company.personal.bonus)}，家庭工资及奖金税 {fmt(company.personal.total)}。
          应税利润 {fmt(company.remaining)}，企税 {fmt(company.citTax)}，分红税 {fmt(company.dividendTax)}，车租个税 {fmt(company.leaseTax)}。
          利润部分综合税率 {pct(company.combinedRate)}（企税 {pct(company.citRate)}，税后分红税 {pct(cit.dividendIitRate)}），较公司全分红少缴 {fmt(company.mixSaving)}。
          小微优惠另须符合行业、资产和人数条件。薪酬须合理且对应实际任职。</p>}
        {sole && <p>{businessVatSummary(r, rules)}
          <a href={vat.vatLawUrl} target="_blank" rel="noreferrer">增值税法第二十三条</a> ·
          <a href={vat.transitionUrl} target="_blank" rel="noreferrer">2026年第10号公告</a></p>}
        <p><span className="smart-scale">各列独立刻度。</span>{cashBasis}</p>
      </div>
    </div>
  </section>
}

function Playbook({ r }: { r: Report }) {
  return <section className="smart-book">
    <div className="smart-heading"><h3>可执行筹划清单</h3><span>按测算差额排序</span></div>
    <p>个人项目按单项调整前后比较。{r.sole && '经营方案与 B 比较。'}{r.company && '车与办公支出单列 D 内的节税额。'}养老金标题金额已减未来领取税。各项金额不可相加。</p>
    <ol className="surface">
      {r.playbook.map(item => <li key={item.id} data-risk={item.risk}>
        <div className="smart-action">
          <h4>{item.title}</h4>
          <strong data-loss={item.saving < 0}>{item.saving ? effect(item.saving) : item.risk === 'redline' ? '禁止' : '¥0'}</strong>
        </div>
        <p>{item.condition}</p>
        <p className="small">{item.dimensions}</p>
        <div className="smart-basis"><span>{risks[item.risk]}</span>{item.citation}
          {item.id === 'redline' && <Link className="smart-auto underline" to={article}>查看车房筹划案例</Link>}
        </div>
      </li>)}
    </ol>
  </section>
}

function LedgerTable({ heading, rows }: { heading: [string, string, string], rows: Rows }) {
  return <table className="smart-table">
    <thead><tr>{heading.map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
    <tbody>{rows.map(([label, a, b]) => <tr key={label}>
      <th scope="row">{label}</th><td>{fmt(a)}</td><td>{fmt(b)}</td>
    </tr>)}</tbody>
  </table>
}

function HouseStress({ house, rules }: { house: NonNullable<SmartAssessment['house']>, rules: CnRules }) {
  const { personal: p, company: c, stressDifference: diff } = house
  const s = rules.smartPlanning
  return <div className="smart-house">
    <h4>{house.years} 年持有与退出压力测试</h4>
    <p>买入 {fmt(house.price)}，期末按 {fmt(house.salePrice)} 出售。{p.exempt ? '个人满足唯一住房持有年限免税假设。' : '个人按实际转让收益计税。'}</p>
    <LedgerTable heading={['全周期税费', '个人购房', '公司购房']} rows={[
      ['买入契税', p.deedTax, c.deedTax],
      ['持有房产税', p.propertyTax, c.propertyTax],
      ['已计折旧税盾', 0, -(c.realizedShield??0)],
      ['土地增值税', 0, c.landValueTax],
      ['增值税及附加', p.vat, c.vatSurtax],
      ['转让所得税', p.iit, c.cit],
      ['分红个税', 0, c.dividendTax],
      ['全周期合计', p.total, house.stressTotal],
    ]}/>
    <div className={'smart-verdict ' + (diff > 0 ? 'more' : '')}>
      {diff > 0 ? <ArrowUpRight size={18}/> : <ArrowDownRight size={18}/>}
      压力情景下公司购房比个人购房{diff > 0 ? '多缴' : '少缴'} {money(Math.abs(diff))}
    </div>
    <p>个人与公司契税按 {pct(p.deedRate)}、{pct(s.companyHouseDeedRate)}。公司房产原值扣减 {pct(s.companyHousePropertyTaxDiscount)} 后按 {pct(s.companyHousePropertyTaxRate)} 计税，年缴 {fmt(c.annualPropertyTax)}。
      账面按 {s.companyHouseDepreciationYears} 年折旧，差额增值税及附加按 {pct(s.companyHouseSellVatSurtaxRate)} 估算。
      小微门槛 {money(rules.smallLowProfitEnterprise.taxableIncomeCap)}，其他资格需另核。</p>
    {houseSummary(house).map(line=><p key={line}>{line}</p>)}
  </div>
}

function Ledger({ r, rules, input }: SummaryProps & { input: SmartDiagnosticInput }) {
  const { company, house } = r
  const s = rules.smartPlanning
  const car = input.carStrategy === 'personal' ? 0 : input.annualBusinessCarExpense
  const office = input.annualBusinessOfficeExpense
  return <section className="surface smart-ledger">
    <div className="smart-annual">
      <h3><ShieldCheck size={19}/>车/房公司化合规账本</h3>
      <p className="smart-warning">{s.companyPurchaseRedlineDoc}　严禁公司付款购车、购房后登记在个人或家属名下，以经营支出掩盖个人分配。</p>
      {company ? <>
        <LedgerTable heading={['年度项目', '个人自付', '公司列支']} rows={[
          ['可扣公务用车', 0, car], ['可扣办公支出', 0, office],
          ['个人车租个税', 0, company.leaseTax],
          ['合计税负下降', 0, company.carSaving + company.officeSaving],
        ]}/>
        <p>公司先列支办公费用{effect(company.officeSaving)}，再列支公务车费用{effect(company.carSaving)}，已重算薪酬与分红。仅限真实经营，保留合同、发票、付款凭证和出车记录。</p>
        {input.carStrategy === 'privateCarForBusiness' && <p>合同租金 {fmt(company.lease)}，其余为公务用车运维。按月减费用后以 {pct(s.privateCarLeaseTaxRate)} 计个人财产租赁税，已计入 D。个体户不得向自己支付租金。</p>}
        {input.carStrategy === 'companyCar' && <p>车辆归公司所有。折旧年限参考 {s.companyCarDepreciationYears} 年，符合条件的设备可核验 {fmt(s.companyCarImmediateCap)} 一次性扣除上限。小规模口径未抵扣车辆 {pct(s.companyCarVatRate)} 进项税。</p>}
      </> : <p>当前不适用公司方案。私车公用须有真实业务、租赁合同与行车凭证，车租须按财产租赁所得缴税。
        {!house && '在经营与车房支出中填入购房总价，可单独比较个人与公司购房。'}</p>}
    </div>
    {house && <HouseStress rules={rules} house={house}/>}
    <Link className="smart-article" to={article}>
      <BookOpen size={16}/>查阅车房筹划与合规红线<ArrowUpRight size={15}/>
    </Link>
  </section>
}

export function SmartDiagnostic({ rules, draft = false }: { rules: CnRules, draft?: boolean }) {
  const [input, setInput] = usePlannerDraft('input',smartPresets[1].input,isInput)
  const [formKey, setFormKey] = useState(0)
  function loadInput(value: SmartDiagnosticInput) {
    setFormKey(prev => prev + 1)
    setInput(value)
  }
  const [priority, setPriority] = usePlannerDraft<'tax' | 'net'>('priority','tax',v=>v==='tax'||v==='net')
  const r = useMemo(() => smartDiagnostic(input, rules, priority), [input, rules, priority])
  const summary = comparisonSummary(r, rules)
  const expanded = input.hasIndependentBusiness || r.tier === 'high' || r.tier === 'ultra'
  return <div className="smart">
    {r.notices.map(line => <p key={line} className="rule-alert">{line}</p>)}
    <ReportHeader input={input} rules={rules} draft={draft}/>
    <section className="surface cash-overview" aria-label="税负与现金变化">
      <div className="smart-heading">
        <h3>{summary.label}</h3>
        <div role="group" aria-label="方案排序">
          <button aria-pressed={priority === 'tax'} onClick={() => setPriority('tax')}>当期税负优先</button>
          <button aria-pressed={priority === 'net'} onClick={() => setPriority('net')}>可支配现金优先</button>
        </div>
      </div>
      <p>{summary.references[0]}</p>
      {r.actual && <section className="actual-baseline" aria-label="真实当前假设基线" aria-live="polite">
        <strong>{summary.references[1]}</strong><p>{summary.references[2]}</p>
      </section>}
      <div className="cash-pair" aria-live="polite">
        {summary.metrics.map(m => <div key={m.title}><strong>{m.title}</strong><span>{m.values}</span></div>)}
      </div>
      <div className="cash-details">{summary.details.map(line => <p key={line}>{line}</p>)}</div>
    </section>
    <div className="presets smart-presets" role="group" aria-label="典型场景">
      {smartPresets.map(({ label, input: values }) =>
        <button key={label} aria-pressed={values === input} onClick={() => loadInput(values)}>{label}</button>)}
    </div>
    <ReportTools input={input} r={r} rules={rules} draft={draft} onRestore={loadInput}/>
    <div className="tool-layout smart-layout">
      <Summary r={r}/>
      <SmartInputs key={formKey} rules={rules} input={input} expanded={expanded}
        update={patch => setInput(prev => ({ ...prev, ...patch }))}/>
      <div className="tool-results">
        <Comparison r={r} rules={rules}/>
        {(r.company || r.house) && <Ledger r={r} rules={rules} input={input}/>}
        <Playbook r={r}/>
        {!r.company && !r.house && <Ledger r={r} rules={rules} input={input}/>}
      </div>
    </div>
    <ReportFooter r={r} rules={rules}/>
  </div>
}
