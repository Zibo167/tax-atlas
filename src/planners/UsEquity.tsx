import { BookOpen } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Area, AreaChart, CartesianGrid, ReferenceArea, ReferenceDot, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import type { UsRules } from '../data'
import {
  calculateIso, calculateRsu, compareEspp,
  type EsppInput, type IsoInput, type RsuInput,
} from '../engines/usEquityEngine'
import { Check, Details, Num, Planner } from './Kit'
import { Filing, Rate, Residence } from './UsInputs'
import { usd, useScenario } from './usScenario'
import { pct } from './format'
import './usEquity.css'

const rsuExample: RsuInput = { status: 'single', state: 'CA', salary: 180_000, vestValue: 120_000 }
const isoExample: IsoInput = { status: 'single', income: 180_000, shares: 2_000, strike: 10, fmv: 40 }
const esppExample: EsppInput = {
  grantPrice: 40, purchasePrice: 60, salePrice: 64, shares: 200,
  lookback: true, ordinaryRate: 0.32, ltcgRate: 0.15,
}
type Scenario<T extends object> = ReturnType<typeof useScenario<T>> & { rules: UsRules }

const modes = [
  ['rsu', 'RSU', '归属补税缺口'],
  ['iso', 'ISO', '行权与 AMT'],
  ['espp', 'ESPP', '处置对比'],
]

export default function UsEquity({ rules }: { rules: UsRules }) {
  const [params, setParams] = useSearchParams()
  const mode = modes.find(([id]) => id === params.get('mode'))?.[0] ?? 'rsu'
  // Keep edits local and independent while switching between awards.
  const rsu = useScenario(rsuExample,'rsu')
  const iso = useScenario(isoExample,'iso')
  const espp = useScenario(esppExample,'espp')
  function choose(id: string) {
    const next = new URLSearchParams(params)
    next.set('mode', id)
    setParams(next, { replace: true })
  }
  return <div className="equity-planner">
    <div className="equity-toolbar">
      <div className="equity-modes" role="group" aria-label="股权激励测算模式">
        {modes.map(([id, name, label]) => <button key={id} aria-pressed={id === mode} onClick={() => choose(id)}>
          <b>{name}</b> {label}
        </button>)}
      </div>
      <Link className="cta" to="/library?entry=us-fed-equity-comp"><BookOpen size={16}/> 美国股权激励税务全解</Link>
    </div>
    {mode === 'iso' ? <Iso rules={rules} {...iso}/> :
      mode === 'espp' ? <Espp rules={rules} {...espp}/> : <Rsu rules={rules} {...rsu}/>}
  </div>
}

function Rsu({ rules, p, edit, set }: Scenario<RsuInput>) {
  const r = calculateRsu(rules, p)
  const policy = rules.federal.equityComp
  const scale = Math.max(r.totalWithholding, r.totalTax, 1)
  const parts = [
    { name: '联邦所得税', amount: r.federalTax, color: 'var(--brand)' },
    { name: '州及地方税', amount: r.stateTax, color: 'var(--green)' },
    { name: '额外医保税', amount: r.additionalMedicare, color: 'var(--gold)' },
  ]
  return <Planner
    presets={<>
      <button onClick={() => set(rsuExample)}>加州 · 单身</button>
      <button onClick={() => set({ ...rsuExample, status: 'mfj', state: 'TX' })}>德州 · 联合申报</button>
      <button onClick={() => set({ ...rsuExample, state: 'NYC', vestValue: 1_200_000 })}>纽约市 · 百万归属</button>
    </>}
    inputs={<>
      <Residence rules={rules} p={p} edit={edit}/>
      <Num label="W-2 底薪" unit="$" value={p.salary} onChange={salary => edit({ salary })}/>
      <Num label="RSU 归属总市值" unit="$" value={p.vestValue} onChange={vestValue => edit({ vestValue })}/>
      <Num label="已另扣税额（选填）" unit="$" value={p.otherWithholding ?? 0} onChange={otherWithholding => edit({ otherWithholding })}/>
      <p>填写全年金额。底薪不含本次归属收入，联合申报时计入配偶工资。</p>
      <p>已另扣税额仅填工资单上归属于 RSU 的州税、市税与额外医保税合计。联邦所得税预扣由系统计算。</p>
    </>}
    metrics={[
      ['联邦补充工资预扣', usd(r.federalWithholding)], ['新增税负合计', usd(r.totalTax)],
      ['预计补税缺口', <span key="gap" className={r.withholdingGap > 0 ? 'caution' : ''}>{usd(r.withholdingGap)}</span>],
      ['归属后净额', usd(r.net)],
    ]}
    basis={<>IRC §83 · <a className="underline" href={rules.taxYear === 2027 ? 'https://www.irs.gov/pub/irs-pdf/p15.pdf#page=24' : 'https://www.irs.gov/pub/irs-prior/p15--2026.pdf#page=23'} target="_blank" rel="noreferrer">IRS Publication 15 ({rules.taxYear}) §7</a>
      {' · '}<a className="underline" href="https://www.irs.gov/instructions/i8959" target="_blank" rel="noreferrer">Form 8959</a></>}
    warning="核对工资单上的州税、市税和额外医保税预扣，再估算尚需补缴的金额。出售时请核对成本基础，避免已计入 W-2 的归属收入重复纳税。"
  >
    <section className="surface tool-chart equity-bars">
      <h3>预扣与归属新增税负</h3>
      <div>预计预扣合计 <b>{usd(r.totalWithholding)}</b></div>
      <div className="equity-track" aria-hidden="true">
        <i style={{ width: pct(r.totalWithholding / scale), background: 'var(--violet)' }}/>
      </div>
      <div>本次归属应缴税额 <b>{usd(r.totalTax)}</b></div>
      <div className="equity-track" aria-hidden="true">
        {parts.map(part => <i key={part.name} style={{ width: pct(part.amount / scale), background: part.color }}/>)}
      </div>
      <ul>{parts.map(part => <li key={part.name}>
        <i style={{ background: part.color }}/>{part.name} <b>{usd(part.amount)}</b>
      </li>)}</ul>
      <p>补税缺口等于新增税负减去联邦预扣和已另扣税额。{p.otherWithholding ? '已计入另扣的 '+usd(p.otherWithholding)+'。' : '当前只扣除联邦预扣。'}负值表示预扣有余。</p>
    </section>
    <Details rows={[
      ['联邦所得税差额', usd(r.federalGap)], ['归属收入联邦实际税率', p.vestValue ? pct(r.federalTax / p.vestValue) : '—'],
      ['州及地方税 · ' + p.state, usd(r.stateTax)], ['额外医保税 · ' + pct(policy.additionalMedicareRate), usd(r.additionalMedicare)],
    ]}/>
    <p>假设 RSU 是当年唯一的补充工资，雇主单列并按固定比例预扣。前 {usd(policy.rsuSupplementalHighThreshold)} 按
      {' '}{pct(policy.rsuSupplementalRate)}，超出部分按 {pct(policy.rsuSupplementalHighRate)}。</p>
    <p>按标准扣除计算归属前后的所得税差额。工资超过 {usd(policy.additionalMedicareThreshold[p.status])} 的部分计入额外医保税。
      未计常规医保税、社安税、税收抵免和跨州分摊。</p>
  </Planner>
}

const shareCount = (n: number) => n.toLocaleString('zh-CN') + ' 股'
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })
const axis = { tickLine: false, axisLine: false, tick: { fill: 'var(--muted)', fontSize: 11 }, tickMargin: 9 }
type IsoResult = ReturnType<typeof calculateIso>

function AmtCurve({ result, shares }: { result: IsoResult; shares: number }) {
  const { curve, maxSafeShares, extraAmt, baselineAmt } = result
  const safe = baselineAmt === 0 ? maxSafeShares : null
  return <section className="surface tool-chart equity-curve">
    <div className="equity-chart-heading">
      <h3>行权股数与额外 AMT</h3>
      <span className={'tag' + (extraAmt > 0 ? ' caution' : '')}>本次 {shareCount(shares)}</span>
    </div>
    <div className="equity-plot">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 420, height: 240 }}>
        <AreaChart data={curve} margin={{ left: 0, right: 24, top: 14, bottom: 4 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 4" vertical={false}/>
          <XAxis {...axis} dataKey="shares" type="number" domain={[0, 'dataMax']} allowDecimals={false}
            tickFormatter={n => compact.format(n)} minTickGap={18}/>
          <YAxis {...axis} width={58} tickFormatter={n => '$' + compact.format(n)}/>
          <Tooltip cursor={{ stroke: 'var(--muted)' }}
            contentStyle={{ background: 'var(--card)', borderColor: 'var(--line)', borderRadius: 8, fontSize: 13 }}
            labelFormatter={v => shareCount(Number(v))} formatter={v => usd(Number(v))}/>
          {safe !== null && <ReferenceArea x1={0} x2={safe} fill="var(--green)" fillOpacity={0.065}/>}
          {safe !== null && <ReferenceLine x={safe} stroke="var(--green)" strokeDasharray="4 4"/>}
          <Area dataKey="extraAmt" name="额外 AMT" type="linear" stroke="var(--amber)" strokeWidth={2.4}
            fill="var(--gold)" fillOpacity={0.12} isAnimationActive={false}/>
          <ReferenceDot x={shares} y={extraAmt} r={5} fill="var(--brand)" stroke="var(--card)" strokeWidth={2}/>
        </AreaChart>
      </ResponsiveContainer>
    </div>
    <div className="equity-legend">
      {safe !== null && <span>零 AMT 上限 {shareCount(safe)}</span>}
      <span>本次额外 AMT {usd(extraAmt)}</span>
    </div>
  </section>
}

function Iso({ rules, p, edit, set }: Scenario<IsoInput>) {
  const r = calculateIso(rules, p)
  const policy = rules.federal.amt
  const { maxSafeShares, maxSafeSpread, baselineAmt } = r
  const available = maxSafeShares !== null && baselineAmt === 0
  return <Planner
    presets={<>
      <button onClick={() => set(isoExample)}>单身 · 2,000 股</button>
      <button onClick={() => set({ ...isoExample, status: 'mfj', income: 300_000 })}>夫妻联合申报</button>
      <button onClick={() => set({ ...isoExample, income: 490_000, shares: 4_000 })}>免税额递减区间</button>
    </>}
    inputs={<>
      <Filing status={p.status} onChange={status => edit({ status })}/>
      <Num label="普通收入（标准扣除前）" unit="$" value={p.income} onChange={income => edit({ income })}/>
      <Num label="ISO 行权股数" step={1} unit="股" value={p.shares} onChange={shares => edit({ shares })}/>
      <Num label="每股行权价" unit="$" value={p.strike} onChange={strike => edit({ strike })}/>
      <Num label="当前公允价 · FMV" unit="$" value={p.fmv} onChange={fmv => edit({ fmv })}/>
      {available && <button className="btn" onClick={() => edit({ shares: maxSafeShares })}>按最大安全股数试算</button>}
      <p>仅考虑行权后持有至年末的 ISO。行权价差计入替代性最低税所得，不计入常规联邦所得。</p>
    </>}
    metrics={[
      ['行权总价差', usd(r.spread)], ['额外 AMT', <span key="amt" className={r.extraAmt > 0 ? 'caution' : ''}>{usd(r.extraAmt)}</span>],
      ['最大安全股数', baselineAmt > 0 ? '无' : maxSafeShares === null ? '不限' : shareCount(maxSafeShares)],
      ['最大安全价差', baselineAmt > 0 ? '无' : maxSafeSpread === null ? '不限' : usd(maxSafeSpread)],
    ]}
    basis={<><a className="underline" href={rules.taxYear === 2027 ? 'https://www.irs.gov/pub/irs-drop/rp-26-35.pdf' : 'https://www.irs.gov/irb/2025-45_IRB'} target="_blank" rel="noreferrer">{policy.docNumber}</a>
      {' · '}<a className="underline" href="https://www.irs.gov/instructions/i6251" target="_blank" rel="noreferrer">Form 6251 · Line 2i</a></>}
    warning="安全额度仅指本模型下联邦 AMT 为零。未计其他 AMT 调整、优惠税率所得、抵免或州税。若行权当年卖出，需重新判断处置所得。"
  >
    {baselineAmt > 0 ? <p className="rule-alert">未行权时已有 {usd(baselineAmt)} 额外 AMT，本年无法通过减少股数使 AMT 归零。</p> :
      r.spreadPerShare === 0 && <p className="rule-alert">公允价未超过行权价，本次行权不增加 AMT 所得。</p>}
    <AmtCurve result={r} shares={p.shares}/>
    <Details rows={[
      ['常规联邦税', usd(r.regularTax)], ['暂定最低税 · TMT', usd(r.tmt)],
      ['AMT 所得 · AMTI', usd(r.amti)], ['可用 AMT 免税额', usd(r.exemption)],
      ['扣除免税额后', usd(r.amtTaxable)], ['每股计税价差', usd(r.spreadPerShare)],
    ]}/>
    <p>暂定最低税超过常规联邦税的部分为额外 AMT。最大安全价差是全年可计入的价差总额，最大安全股数按当前每股价差取整。</p>
    <p>起始免税额 {usd(policy.exemption[p.status])}，AMTI 超过 {usd(policy.phaseoutThreshold[p.status])} 后，
      按超出额的 {pct(policy.phaseoutRate)} 递减至零。扣除免税额后，前 {usd(policy.rate28Threshold)} 适用
      {' '}{pct(policy.rate26)}，其余适用 {pct(policy.rate28)}。</p>
  </Planner>
}

function Espp({ rules, p, edit, set }: Scenario<EsppInput>) {
  const { pricePaid, discountRate, immediate, qualifying, taxDifference, netDifference } = compareEspp(rules, p)
  const max = rules.federal.equityComp.esppMaxDiscountRate
  const rows: [string, number, number][] = [
    ['卖出单价', p.purchasePrice, p.salePrice],
    ['普通所得', immediate.ordinaryIncome, qualifying.ordinaryIncome],
    ['长期资本利得', immediate.capitalGain, qualifying.capitalGain],
    ['普通所得税', immediate.ordinaryTax, qualifying.ordinaryTax],
    ['长期利得税', immediate.capitalTax, qualifying.capitalTax],
    ['联邦税合计', immediate.totalTax, qualifying.totalTax],
    ['税后收益', immediate.netGain, qualifying.netGain],
  ]
  return <Planner
    presets={<>
      <button onClick={() => set(esppExample)}>回看低价 · 持有上涨</button>
      <button onClick={() => set({ ...esppExample, lookback: false })}>无回看条款</button>
      <button onClick={() => set({ ...esppExample, salePrice: 30 })}>持有后下跌</button>
    </>}
    inputs={<>
      <Num label="授予日股价" unit="$" value={p.grantPrice} onChange={grantPrice => edit({ grantPrice })}/>
      <Num label="购买日股价" unit="$" value={p.purchasePrice} onChange={purchasePrice => edit({ purchasePrice })}/>
      <Num label="合格卖出日股价" unit="$" value={p.salePrice} onChange={salePrice => edit({ salePrice })}/>
      <Rate label="折扣率" value={discountRate} max={max} onChange={discountRate => edit({ discountRate })}/>
      <Check label="启用 Lookback（两日股价取低）" checked={p.lookback} onChange={lookback => edit({ lookback })}/>
      <Num label="购入股数" step={1} unit="股" value={p.shares} onChange={shares => edit({ shares })}/>
      <Rate label="普通所得边际税率" value={p.ordinaryRate} onChange={ordinaryRate => edit({ ordinaryRate })}/>
      <Rate label="长期利得税率 · LTCG" value={p.ltcgRate} onChange={ltcgRate => edit({ ltcgRate })}/>
      <p>折扣率上限 {pct(max)}。购入即卖采用购买日股价，卖出日股价只影响合格处置。</p>
    </>}
    metrics={[
      ['每股买入成本', usd(pricePaid)], ['即卖联邦税', usd(immediate.totalTax)],
      ['合格处置联邦税', usd(qualifying.totalTax)], ['联邦税差额', usd(taxDifference)],
    ]}
    basis={<>IRC §423 · <a className="underline" href="https://www.irs.gov/publications/p525" target="_blank" rel="noreferrer">IRS Publication 525 · Employee Stock Purchase Plan</a></>}
    warning="合格处置需同时满足授予后满 2 年、购入后满 1 年的持有期要求。请结合 Form 3922 核对日期和成本。未计州税、净投资收益税或资本亏损抵税。"
  >
    <section className="surface tool-chart equity-sale">
      <h3>ESPP 合格与非合格处置</h3>
      <table aria-label="ESPP 处置税负明细">
        <thead><tr><th scope="col">项目</th>
          <th scope="col">非合格处置<small>购入即卖</small></th>
          <th scope="col">合格处置<small>满足持有期</small></th>
        </tr></thead>
        <tbody>{rows.map(([label, now, later]) => <tr key={label}>
          <th scope="row">{label}</th><td>{usd(now)}</td><td>{usd(later)}</td>
        </tr>)}</tbody>
      </table>
      <p>联邦税差额为即卖税额减去合格处置税额。计入股价变动后，合格处置的税后收益
        {netDifference === 0 ? '与即卖相同' : (netDifference > 0 ? '比即卖多 ' : '比即卖少 ') + usd(Math.abs(netDifference))}。</p>
    </section>
    <p>即卖时，购买日股价与实付价之间的差额计入普通所得。合格处置时，普通所得取授予日折扣额与实际盈利的较低值，
      余额为长期资本利得。若亏损，普通所得为零，亏损按长期资本损失列示。</p>
  </Planner>
}
