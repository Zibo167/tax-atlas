import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { sources, type UsRules } from '../data'
import {
  accountRates, compareNra, harvestLosses, investmentTax, projectAccounts,
  type AccountPlan, type FilingStatus, type Harvest, type Investment, type NraPlan, type State,
} from '../engines/usTaxEngine'
import { Chart, Check, Choice, Details, Num, Planner } from './Kit'
import { money, pct } from './format'

type Props = { rules: UsRules }
const usd = (value: number) => money(value, '$')
const percentage = (value: number) => Number((value * 100).toFixed(8))
const statusOptions = { single: '单身 · Single', mfj: '已婚联合申报 · MFJ', hoh: '户主 · HoH' }
const stateOptions = (rules: UsRules) =>
  Object.fromEntries(Object.entries(rules.states).map(([code, s]) => [code, s.nameZh]))

function Authority({ id, label }: { id: string; label: string }) {
  const source = sources.find(item => item.id === id)
  if (!source) return label
  return <a className="underline" href={source.url} title={source.authority} target="_blank" rel="noreferrer">{label}</a>
}

function useScenario<T extends object>(initial: T) {
  const [p, set] = useState(initial)
  function edit(values: Partial<T>) {
    set(current => ({ ...current, ...values }))
  }
  return { p, set, edit }
}

function Rate({ label, value, onChange, signed = false }: {
  label: string; value: number; onChange: (n: number) => void; signed?: boolean
}) {
  return <Num label={label} value={percentage(value)} unit="%" min={signed ? -100 : 0} max={100}
    onChange={n => onChange(n / 100)} />
}

function HouseholdSources() {
  return <div>2026 户主税档参考　<a className="underline" href="https://www.irs.gov/irb/2025-45_IRB"
    target="_blank" rel="noreferrer">IRS Rev. Proc. 2025-32 表 2</a> · <a className="underline"
    href="https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html" target="_blank"
    rel="noreferrer">加州 FTB Schedule Z</a></div>
}

type Location = { state: State; status: FilingStatus }
function Residence({ rules, p, edit }: Props & {
  p: Location; edit: (value: Partial<Location>) => void
}) {
  return <>
    <Choice label="联邦申报身份" value={p.status} options={statusOptions}
      onChange={value => edit({ status: value as FilingStatus })} />
    <Choice label="税务居民所在地" value={p.state} options={stateOptions(rules)}
      onChange={value => edit({ state: value as State })} />
  </>
}

function Investments({ rules }: Props) {
  const sample: Investment & Location = {
    state: 'CA', status: 'single', income: 100_000, shortGain: 20_000, longGain: 180_000,
    ordinaryDividends: 0, qualifiedDividends: 0, hsaAddback: 0, magiAdjustment: 0,
  }
  const [params]=useSearchParams()
  const state=params.get('state') ?? ''
  const { p, set, edit } = useScenario({...sample, state:Object.hasOwn(rules.states,state)?state as State:sample.state})
  const { federal: f, comparisons } = investmentTax(rules, p)
  const s = comparisons.find(row => row.state === p.state)!
  const florida = comparisons.find(row => row.state === 'FL')!
  const { federal, states } = rules
  const stateDetails: [string, string][] = s.recapture > 0 ? [
    ['纽约州应税所得', usd(s.taxable)], ['纽约州税（回补前）', usd(s.base)],
    ['纽约州高收入回补（Benefit Recapture）', usd(s.recapture)],
  ] : [['州税（含附加）', usd(s.base + s.surcharge)]]
  return <Planner
    presets={<>
      <button onClick={() => set(sample)}>加州与佛州 · 盈利 20 万</button>
      <button onClick={() => set({ ...sample, state: 'FL', income: 56_100, shortGain: 0, longGain: 20_000 })}>低收入年 · 利得堆叠</button>
      <button onClick={() => set({ ...sample, state: 'WA', longGain: 1_500_000 })}>华州 · 大额卖出</button>
    </>}
    inputs={<>
      <Residence rules={rules} p={p} edit={edit} />
      <Num label="工资等普通收入（标准扣除前）" unit="$" value={p.income} onChange={income => edit({ income })}/>
      <Num label="短期净利得 · STCG" unit="$" value={p.shortGain} onChange={shortGain => edit({ shortGain })}/>
      <Num label="长期净利得 · LTCG" unit="$" value={p.longGain} onChange={longGain => edit({ longGain })}/>
      <Num label="普通股息（不含合格部分）" unit="$" value={p.ordinaryDividends} onChange={ordinaryDividends => edit({ ordinaryDividends })}/>
      <Num label="合格股息" unit="$" value={p.qualifiedDividends} onChange={qualifiedDividends => edit({ qualifiedDividends })}/>
      <Num label="HSA 州税加回额" unit="$" value={p.hsaAddback ?? 0} onChange={hsaAddback => edit({ hsaAddback })}/>
      <Num label="MAGI 额外加回额" unit="$" value={p.magiAdjustment ?? 0} onChange={magiAdjustment => edit({ magiAdjustment })}/>
    </>}
    metrics={[
      [p.state + ' 合计税负', usd(s.totalTax)], ['佛州同收入税负', usd(florida.totalTax)],
      ['州及地方税差额', usd(s.totalTax - florida.totalTax)], ['实际税率', pct(f.agi ? s.totalTax / f.agi : 0)],
    ]}
    basis={<>
      <Authority id="us-irs-2026" label="IRC §1(h) · §1411"/> · <Authority id="us-ca-ftb" label="CA RTC §17041"/> ·{' '}
      <Authority id="us-ny-dtf" label="NY Tax Law §601 · NYC §11-1701"/> · <Authority id="us-wa-dor" label="RCW 82.87"/>
      {p.status === 'hoh' && <HouseholdSources />}
    </>}
    warning="按全年居民和标准扣除估算。请先核实股息资格与实际居住事实，不能仅凭邮寄地址选择低税州。未计入抵免、替代性最低税或跨州收入分摊。"
  >
    <Chart title="相同收入下的税后金额" data={comparisons} kind="bar" x="state" series={{ net: '全年税后净额' }}/>
    <Details rows={[
      ['普通应税所得', usd(f.ordinaryTaxable)], ['联邦普通所得税', usd(f.ordinaryTax)],
      ['长期利得与合格股息税', usd(f.ltcgTax)], ['净投资收益税 · NIIT', usd(f.niitTax)],
      ...stateDetails, ['市税', usd(s.local)],
      ['联邦零税档剩余空间', usd(f.zeroHeadroom)], ['可再实现的零税利得', usd(f.harvestingRoom)],
    ]}/>
    <p>标准扣除 {usd(federal.standardDeduction[p.status])} 先抵普通收入，余额再抵长期利得和合格股息。
      本次叠加后，{f.stack.map(b => pct(b.rate) + ' 档计入 ' + usd(b.amount)).join('，')}。
      可再实现额包含未用完的标准扣除，仅指联邦利得税。</p>
    <p>MAGI 为 {usd(f.magi)}，NIIT 对净投资收益与超出 {usd(federal.niit.thresholds[p.status])} 的金额取较小者，
      本次按 {usd(f.niitBase)} × {pct(federal.niit.rate)} 计算。</p>
    {p.state === 'CA' && <p>加州对长期利得按普通所得计税。超额附加税 {usd(s.surcharge)} 已计入州税。</p>}
    {p.state === 'WA' && <p>华州只对符合条件的长期利得征税。扣除 {usd(states.WA.ltcgStandardDeduction)} 后，
      应税额为 {usd(s.taxable)}，其中超过 {usd(states.WA.ltcgSurtaxThreshold)} 的部分适用
      {pct(states.WA.ltcgBaseRate + states.WA.ltcgSurtaxRate)}。</p>}
    {s.recapture > 0 && <p>纽约州 AGI 超过 {usd(states.NY.highIncomeRecaptureAgi)} 后，低税档优惠按
      <a className="underline" href="https://www.tax.ny.gov/forms/html-instructions/2026/it/it201i-2026.htm"
        target="_blank" rel="noreferrer"> IT-201 工作表</a>分档回补。过渡区间为 {usd(states.NY.recapturePhaseInBand)}，
      回补后州税为 {usd(s.base + s.surcharge)}，市税另计。</p>}
  </Planner>
}

function Losses({ rules }: Props) {
  const rates = accountRates(rules, { income: 150_000, status: 'single', state: 'FL' })
  const sample = { shortGain: 12_000, shortLoss: 4_000, longGain: 4_000, longLoss: 20_000, mfs: false, availableOrdinary: 100_000 }
  const { p, set, edit } = useScenario<Omit<Harvest, 'ordinaryRate' | 'ltcgRate'> & {
    ordinaryRate?: number; ltcgRate?: number
  }>(sample)
  const input = { ...p, ordinaryRate: p.ordinaryRate ?? rates.ordinary, ltcgRate: p.ltcgRate ?? rates.qualified }
  const h = harvestLosses(rules, input)
  const policy = rules.federal.lossHarvesting
  const cap = p.mfs ? policy.ordinaryIncomeOffsetCapMfs : policy.ordinaryIncomeOffsetCap
  const gains = p.shortGain + p.longGain
  const stages = [
    { stage: '同类互抵', short: h.shortNet, long: h.longNet },
    { stage: '跨类互抵', short: h.shortAfter, long: h.longAfter },
    { stage: '抵扣后', short: h.shortAfter > 0 ? h.shortAfter : -h.shortCarry, long: h.longAfter > 0 ? h.longAfter : -h.longCarry },
  ]
  return <Planner
    presets={<>
      <button onClick={() => set(sample)}>长亏抵短盈</button>
      <button onClick={() => set({ ...sample, shortLoss: 14_000, longLoss: 0 })}>短亏抵长盈</button>
      <button onClick={() => set({ ...sample, shortLoss: 18_000, mfs: true })}>夫妻分别申报</button>
    </>}
    inputs={<>
      <Num label="短期利得" unit="$" value={p.shortGain} onChange={shortGain => edit({ shortGain })}/>
      <Num label="短期亏损（填正数）" unit="$" value={p.shortLoss} onChange={shortLoss => edit({ shortLoss })}/>
      <Num label="长期利得" unit="$" value={p.longGain} onChange={longGain => edit({ longGain })}/>
      <Num label="长期亏损（填正数）" unit="$" value={p.longLoss} onChange={longLoss => edit({ longLoss })}/>
      <Num label="可抵扣的普通应税所得" unit="$" value={p.availableOrdinary ?? 0} onChange={availableOrdinary => edit({ availableOrdinary })}/>
      <Rate label="普通所得边际税率（含州税）" value={input.ordinaryRate} onChange={ordinaryRate => edit({ ordinaryRate })}/>
      <Rate label="长期利得边际税率（含州税）" value={input.ltcgRate} onChange={ltcgRate => edit({ ltcgRate })}/>
      <Check label="已婚分别申报 · MFS" checked={p.mfs} onChange={mfs => edit({ mfs })}/>
    </>}
    metrics={[
      ['实现亏损前税额', usd(h.before)], ['抵扣后净税额', usd(h.after)],
      ['本年预计节税', usd(h.saved)], ['下年结转亏损', usd(h.carryforward)],
    ]}
    basis={<>Schedule D · IRC §1091 · §1211 · §1212 · <Authority id="us-irs-pub550" label="IRS Publication 550"/></>}
    warning={'亏损卖出前后各 ' + policy.washSaleWindowDays + ' 天内买入实质相同证券，可能触发洗售。请一并核查配偶账户、退休账户及股息自动再投资。'}
  >
    <Chart title="短期与长期盈亏的抵扣顺序" kind="bar" x="stage" data={stages} series={{ short: '短期净额', long: '长期净额' }}/>
    <Details rows={[
      ['跨类互抵', usd(h.crossed)], ['抵扣普通所得', usd(h.ordinaryOffset)],
      ['短期亏损结转', usd(h.shortCarry)], ['长期亏损结转', usd(h.longCarry)],
    ]}/>
    <p>先分别计算短期和长期净额，再用一方净亏损抵另一方净利得。剩余净亏损本年最多抵扣
      {usd(cap)} 普通所得，优先使用短期亏损，余下部分保留原类别逐年结转。</p>
    <p>按输入的固定边际税率估算，假设损失均可确认且州税处理与联邦一致。
      {gains > 0 && <>抵扣后净税额占原利得 {pct(h.after / gains)}。</>}
      负数代表抵减其他普通所得的税款，不等于实际退税。</p>
  </Planner>
}

function MarketInputs({ p, edit }: {
  p: Pick<AccountPlan, 'growth' | 'years' | 'yieldRate'>
  edit: (values: Partial<Pick<AccountPlan, 'growth' | 'years' | 'yieldRate'>>) => void
}) {
  return <>
    <Num label="持有年限" value={p.years} min={1} max={60} step={1} slider unit="年" onChange={years => edit({ years })}/>
    <Rate label="年化价格涨幅（不含股息）" value={p.growth} signed onChange={growth => edit({ growth })}/>
    <Rate label="年化股息率" value={p.yieldRate} onChange={yieldRate => edit({ yieldRate })}/>
  </>
}

function Accounts({ rules }: Props) {
  const sample = {
    state: 'CA' as const, status: 'single' as const, income: 100_000,
    years: 20, recurring: true, growth: 0.05, yieldRate: 0.02, family: false,
  }
  const { p, set, edit } = useScenario<Omit<AccountPlan, 'retirementRate' | 'budget'> & {
    retirementRate?: number; budget?: number; family: boolean
  }>(sample)
  const limits = rules.federal.contributionLimits
  const cap = Math.min(limits.k401Employee, limits.ira, p.family ? limits.hsaFamily : limits.hsaSelf)
  const budget = Math.min(p.budget ?? cap, cap)
  const retirement = accountRates(rules, { ...p, income: 65_000 })
  const retirementRate = p.retirementRate ?? Math.min(1, retirement.ordinary + retirement.stateRate)
  const { annual, rates } = projectAccounts(rules, { ...p, budget, retirementRate })
  const last = annual[annual.length - 1]
  const names = { taxable: '应税账户', traditional: 'Traditional', roth: 'Roth', hsa: 'HSA' }
  const best = (Object.keys(names) as (keyof typeof names)[]).sort((a, b) => last[b] - last[a])[0]
  const taxDifference = last.taxes.taxable - last.taxes[best]
  const curve = annual.map(x => ({ ...x, year: '第' + x.year + '年' }))
  return <Planner
    presets={<>
      <button onClick={() => set(sample)}>加州 · 20 年定投</button>
      <button onClick={() => set({ ...sample, state: 'FL', years: 30 })}>佛州 · 30 年定投</button>
      <button onClick={() => set({ ...sample, recurring: false, family: true, years: 10 })}>家庭 · 单笔持有</button>
    </>}
    inputs={<>
      <Residence rules={rules} p={p} edit={edit} />
      <Num label="年度普通收入（含投入预算）" unit="$" value={p.income} onChange={income => edit({ income })}/>
      <Check label="采用家庭 HSA 限额" checked={p.family} onChange={family => edit({ family })}/>
      <Num label={'每次税前预算 · 上限 ' + usd(cap)} unit="$" value={budget} max={cap} onChange={budget => edit({ budget })}/>
      <Check label="每年年初投入相同预算" checked={p.recurring} onChange={recurring => edit({ recurring })}/>
      <MarketInputs p={p} edit={edit} />
      <Rate label="退休时普通所得税率（含州税）" value={retirementRate} onChange={retirementRate => edit({ retirementRate })}/>
    </>}
    metrics={[
      ['应税账户期末', usd(last.taxable)], [names[best] + ' 期末最高', usd(last[best])],
      ['最大净值增量', usd(last[best] - last.taxable)], ['HSA 州税损耗', usd(last.hsaStateDrag)],
    ]}
    basis={<>IRC §401(k) · §408A · §223 · <a className="underline" href="https://www.irs.gov/publications/p969" target="_blank" rel="noreferrer">IRS Publication 969</a> · California Schedule CA
      {p.status === 'hoh' && <HouseholdSources />}</>}
    warning="假定满足各账户资格，Traditional 全额可扣除，Roth 合规提取，HSA 用于合格医疗支出。供款前须核实收入门槛、保险资格和雇主供款占用额。"
  >
    {budget > p.income && <p><strong>投入预算超过所填收入。</strong> 请核实供款资格与预算来源后再比较。</p>}
    <Chart title="各年末变现后的净资产" kind={curve.length === 1 ? 'bar' : 'line'} x="year" data={curve} series={names}/>
    <Details rows={[
      ['Traditional 401(k) / IRA', usd(last.traditional)], ['Roth IRA', usd(last.roth)],
      ['HSA', usd(last.hsa)], ['应税账户', usd(last.taxable)],
      ['应税账户累计股息税', usd(last.taxableDividendTax)], ['应税账户期末利得税', usd(last.taxableExitTax)],
      ['应税账户累计税款', usd(last.taxes.taxable)], [names[best] + ' 累计税款', usd(last.taxes[best])],
      ['较应税账户少缴', usd(taxDifference)], ['税款占税前终值', last.gross > 0 ? pct(last.taxes[best] / last.gross) : '—'],
    ]}/>
    <p>税前预算共用上限 {usd(cap)}，取个人 401(k)、IRA 和所选 HSA 基本限额中的最低值。
      {p.recurring ? '每年年初投入。' : '仅期初投入一次。'}股息扣税后再投，变现时只对增值部分计税。</p>
    <p>投入预算对应联邦税率 {pct(rates.ordinary)}，州及地方税率 {pct(rates.stateRate)}。
      每年假设普通收入和税档不变，合格股息与变现利得按长期利得叠加计税，计入适用的 NIIT 和纽约州高收入回补。
      退休税率默认按普通收入 {usd(65_000)} 估算。</p>
    <p>累计税款包含投入、持有和变现环节的名义税额。净值增量还包括复利差异。</p>
    {!rules.states[p.state].hsaStateTaxConformity && <p><strong>{p.state} 不承认联邦 HSA 优惠。</strong>
      模型从同一预算扣除州税，计入 HSA 股息税 {usd(last.hsaDividendTax)} 及变现利得州税。
      州税损耗包含少投入和少复利的影响。</p>}
  </Planner>
}

function Nonresident({ rules }: Props) {
  const sample: NraPlan = {
    principal: 150_000, years: 20, growth: 0.06, yieldRate: 0.02,
    usFee: 0.0003, irelandFee: 0.0007, w8ben: true,
  }
  const { p, set, edit } = useScenario(sample)
  const x = compareNra(rules, p)
  const first = x.annual[0], last = x.annual[x.annual.length - 1]
  const policy = rules.nraInvestment
  const curve = x.annual.map(y => ({ ...y, year: '第' + y.year + '年' }))
  return <Planner
    presets={<>
      <button onClick={() => set(sample)}>中国居民 · 15 万美元</button>
      <button onClick={() => set({ ...sample, w8ben: false })}>未享协定税率</button>
      <button onClick={() => set({ ...sample, principal: 1_200_000, yieldRate: 0.04 })}>高股息大额组合</button>
    </>}
    inputs={<>
      <Num label="初始投资本金" unit="$" value={p.principal} onChange={principal => edit({ principal })}/>
      <MarketInputs p={p} edit={edit}/>
      <Rate label="美国 ETF 年费率" value={p.usFee} onChange={usFee => edit({ usFee })}/>
      <Rate label="爱尔兰 UCITS 年费率" value={p.irelandFee} onChange={irelandFee => edit({ irelandFee })}/>
      <Check label="符合中美协定并已提交有效 W-8BEN" checked={p.w8ben} onChange={w8ben => edit({ w8ben })}/>
    </>}
    metrics={[
      ['直投期末净值', usd(last.us)], ['UCITS 期末净值', usd(last.ie)],
      ['当前潜在遗产税差额', usd(x.currentEstate.tax)], ['直投当前超额资产', usd(x.currentEstate.excess)],
    ]}
    basis={<>IRC §871 · <Authority id="us-treasury-treaties" label="中美协定第 9 条 · 美爱协定第 10 条"/> · <a className="underline" href="https://www.irs.gov/instructions/i706na" target="_blank" rel="noreferrer">Form 706-NA</a></>}
    warning="本例假设美国非居民、非公民，在美停留未触发资本利得征税，收益与美国经营无实际联系。中国税务居民仍须核实全球所得申报及境外税收抵免（FTC），基金内部预提税不等同于个人可抵免税款。"
  >
    <Chart title="股息再投入后的净资产" x="year" data={curve} kind={curve.length === 1 ? 'bar' : 'line'}
      series={{ us: '美国 ETF', ie: '爱尔兰 UCITS' }}/>
    <Details rows={[
      ['首年直投股息税 · ' + pct(x.usRate), usd(first.usWithheld)],
      ['首年 UCITS 股息税 · ' + pct(x.irelandRate), usd(first.ieWithheld)],
      ['直投累计股息税', usd(last.cumulativeUs)], ['UCITS 累计股息税', usd(last.cumulativeIe)],
      ['直投期末潜在美国遗产税', usd(x.futureEstate.tax)], ['UCITS 对应美国遗产税', usd(x.irelandUsEstateTax)],
    ]}/>
    <p>两种路径按相同的价格涨幅和股息率估算，逐年扣除股息预提税及基金费率。期末净值未扣居住国税款或遗产税。
      {last.us === last.ie ? '两者期末净值相同。' :
        (last.us > last.ie ? '直投' : 'UCITS') + '期末净值高出 ' + usd(Math.abs(last.us - last.ie)) + '。'}</p>
    <p><strong>美国遗产税敞口</strong>　假设仅持有该组合、无其他抵扣或既往赠与，按
      {usd(policy.nraEstateTaxExemption)} 对应抵免额和累进税表估算。最高边际税率
      {pct(policy.nraEstateTaxTopRate)}，按最高档估算的当前税额上界为 {usd(x.currentEstate.upperBound)}。
      爱尔兰注册基金份额按非美国本土资产处理。</p>
  </Planner>
}

export default function USA({ tool, rules }: Props & { tool: string }) {
  switch (tool) {
    case 'us-loss-harvest': return <Losses rules={rules}/>
    case 'us-accounts-sim': return <Accounts rules={rules}/>
    case 'us-nra-ucits': return <Nonresident rules={rules}/>
    default: return <Investments rules={rules}/>
  }
}
