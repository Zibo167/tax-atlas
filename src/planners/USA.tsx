import { useSearchParams } from 'react-router-dom'
import { usePlannerDraft } from './usePlannerDraft'
import { sourceById } from '../policy'
import type { UsRules } from '../data'
import {
  accountRates, compareNra, federalTax, harvestLosses, investmentTax, projectAccounts, saleLabels,
  type AccountPlan, type Harvest, type Investment, type NraPlan, type State,
} from '../engines/usTaxEngine'
import type { Account } from '../engines/accountEligibility'
import { Chart, Choice, Check, Details, Num, Planner } from './Kit'
import { pct } from './format'
import UsEquity from './UsEquity'
import { Rate, Residence } from './UsInputs'
import { usd, useScenario } from './usScenario'

type Props = { rules: UsRules }

function Authority({ id, label }: { id: string; label: string }) {
  const source = sourceById(id)
  if (!source) return label
  return <a className="underline" href={source.url} title={source.authority} target="_blank" rel="noreferrer">{label}</a>
}

function HouseholdSources({ rules }: Props) {
  if (rules.taxYear === 2027) return <div>2027 户主税档 · <Authority id="us-irs-2027" label="Rev. Proc. 2026-35 表 2"/></div>
  return <div>2026 户主税档参考　<a className="underline" href="https://www.irs.gov/irb/2025-45_IRB"
    target="_blank" rel="noreferrer">IRS Rev. Proc. 2025-32 表 2</a> · <a className="underline"
    href="https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html" target="_blank"
    rel="noreferrer">加州 FTB Schedule Z</a></div>
}

function Investments({ rules }: Props) {
  const sample: Investment & { state: State } = {
    state: 'CA', status: 'single', income: 100_000, shortGain: 20_000, longGain: 180_000,
    ordinaryDividends: 0, qualifiedDividends: 0, hsaAddback: 0, magiAdjustment: 0,
  }
  const [params] = useSearchParams()
  const state = params.get('state') ?? ''
  const { p, set, edit } = useScenario({ ...sample, state: Object.hasOwn(rules.states, state) ? state as State : sample.state }, 'main',
    Object.hasOwn(rules.states, state) ? {state:state as State} : undefined)
  const [separate, setSeparate] = usePlannerDraft('federalMfs', false)
  const mfs = rules.taxYear === 2027 && separate
  const { federal: regular, comparisons } = investmentTax(rules, p)
  const f = mfs ? federalTax(rules, { ...p, status: 'mfs' }) : regular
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
      {rules.taxYear === 2027 && <Check label="夫妻分别申报 · MFS（仅联邦）" checked={mfs} onChange={setSeparate}/>}
      {!mfs && <Residence rules={rules} p={p} edit={edit} />}
      <Num label="工资等普通收入（标准扣除前）" unit="$" value={p.income} onChange={income => edit({ income })}/>
      <Num label="短期净利得 · STCG" unit="$" value={p.shortGain} onChange={shortGain => edit({ shortGain })}/>
      <Num label="长期净利得 · LTCG" unit="$" value={p.longGain} onChange={longGain => edit({ longGain })}/>
      <Num label="普通股息（不含合格部分）" unit="$" value={p.ordinaryDividends} onChange={ordinaryDividends => edit({ ordinaryDividends })}/>
      <Num label="合格股息" unit="$" value={p.qualifiedDividends} onChange={qualifiedDividends => edit({ qualifiedDividends })}/>
      {!mfs && <Num label="HSA 州税加回额" unit="$" value={p.hsaAddback ?? 0} onChange={hsaAddback => edit({ hsaAddback })}/>}
      <Num label="MAGI 额外加回额" unit="$" value={p.magiAdjustment ?? 0} onChange={magiAdjustment => edit({ magiAdjustment })}/>
    </>}
    metrics={mfs ? [['MFS 联邦税', usd(f.total)], ['仅联邦税后', usd(f.agi - f.total)]] : [
      [p.state + ' 合计税负', usd(s.totalTax)], ['佛州同收入税负', usd(florida.totalTax)],
      ['州及地方税差额', usd(s.totalTax - florida.totalTax)], ['实际税率', pct(f.agi ? s.totalTax / f.agi : 0)],
    ]}
    basis={<>
      <Authority id={'us-irs-' + rules.taxYear} label={rules.taxYear === 2027 ? 'Rev. Proc. 2026-35' : 'Rev. Proc. 2025-32'}/> · <a className="underline" href="https://www.irs.gov/taxtopics/tc559" target="_blank" rel="noreferrer">NIIT · Topic 559</a> · <Authority id="us-ca-ftb" label="FTB 2026 税率表"/> ·{' '}
      <Authority id="us-ny-dtf" label="NY Tax Law §601 · NYC §11-1701"/> · <Authority id="us-wa-dor" label="RCW 82.87"/> ·{' '}
      <Authority id="us-de-rev" label="30 Del. C. §1102"/> · <Authority id="us-fl-dor" label="Florida DOR"/> ·{' '}
      <Authority id="us-tx-comptroller" label="Texas Comptroller"/> · <Authority id="us-nv-tax" label="Nevada Department of Taxation"/>
      {!mfs && p.status === 'hoh' && <HouseholdSources rules={rules} />}
    </>}
    warning="按全年居民和标准扣除估算。请先核实股息资格与实际居住事实，不能仅凭邮寄地址选择低税州。未计入抵免、替代性最低税或跨州收入分摊。"
  >
    {mfs && <p className="rule-alert">MFS 仅测算联邦税，假定配偶未逐项扣除。暂停州税和地区排名。</p>}
    {!mfs && rules.taxYear === 2027 && <p className="rule-alert">{p.state} · 2027 州税参数待核实，含州税结果仅参考 2026 历史数据。</p>}
    {!mfs && <Chart title={rules.taxYear === 2027 ? '相同收入下的税后金额（州税参考 2026 年）' : '相同收入下的税后金额'} data={comparisons} kind="bar" x="state" series={{ net: '全年税后净额' }}/>}
    <Details rows={[
      ['普通应税所得', usd(f.ordinaryTaxable)], ['联邦普通所得税', usd(f.ordinaryTax)],
      ['长期利得与合格股息税', usd(f.ltcgTax)], ['净投资收益税 · NIIT', usd(f.niitTax)],
      ['联邦税合计', usd(f.total)], ...(mfs ? [] : stateDetails), ...(mfs ? [] : [['市税', usd(s.local)] as [string,string]]),
      ['联邦零税档剩余空间', usd(f.zeroHeadroom)], ['可再实现的零税利得', usd(f.harvestingRoom)],
    ]}/>
    <p>标准扣除 {usd(f.deduction)} 先抵普通收入，余额再抵长期利得和合格股息。
      本次叠加后，{f.stack.map(b => pct(b.rate) + ' 档计入 ' + usd(b.amount)).join('，')}。
      可再实现额包含未用完的标准扣除，仅指联邦利得税。</p>
    <p>MAGI 为 {usd(f.magi)}，NIIT 对净投资收益与超出 {usd(f.threshold)} 的金额取较小者，
      本次按 {usd(f.niitBase)} × {pct(federal.niit.rate)} 计算。</p>
    {!mfs && p.state === 'CA' && <p>加州对长期利得按普通所得计税。超额附加税 {usd(s.surcharge)} 已计入州税。</p>}
    {!mfs && p.state === 'DE' && <p>扣除特拉华州标准扣除额 {usd(states.DE.standardDeduction[p.status])} 后，
      州应税所得为 {usd(s.taxable)}。{states.DE.notes}</p>}
    {!mfs && p.state === 'NV' && <p>{states.NV.notes}</p>}
    {!mfs && p.state === 'WA' && <p>华州只对符合条件的长期利得征税。扣除 {usd(states.WA.ltcgStandardDeduction)} 后，
      应税额为 {usd(s.taxable)}，其中超过 {usd(states.WA.ltcgSurtaxThreshold)} 的部分适用
      {pct(states.WA.ltcgBaseRate + states.WA.ltcgSurtaxRate)}。</p>}
    {!mfs && s.recapture > 0 && <p>纽约州 AGI 超过 {usd(states.NY.highIncomeRecaptureAgi)} 后，低税档优惠按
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

const accountNames: Record<Account, string> = {
  taxable: '应税账户', traditional401k: 'Traditional 401(k)', traditionalIra: 'Traditional IRA', roth: 'Roth IRA', hsa: 'HSA',
}
const choices = { unknown: '待确认', yes: '是', no: '否' }
const theoryNotice = '理论复利比较：假设各账户均已满足法定供款及抵扣资格，不代表本人实际可供款额度'

function Accounts({ rules }: Props) {
  const sample: Required<AccountPlan> & { autoEarned: boolean; autoMagi: boolean; autoRate: boolean } = {
    state: 'CA', status: 'single', income: 100_000, autoEarned: true, autoMagi: true, autoRate: true,
    years: 20, recurring: true, growth: 0.05, yieldRate: 0.02, family: false,
    budget: 4400, retirementRate: 0.22, accountMode: 'actual', saleMode: 'yearEnd', funding: 'wages',
    earnedIncome: 100_000, magi: 100_000, age: 45, employerPlan: 'unknown', spousePlan: 'unknown',
    used401k: 0, usedIra: 0, usedRoth: 0, usedHsa: 0, hdhp: 'unknown', coveredMonths: 12,
    hsaEligible: 'unknown', withdrawalAge: 65, hsaUse: 'medical', rothYears: 20,
  }
  const { p, set, edit } = useScenario(sample, 'accounts-v2')
  const retirement = accountRates(rules, { ...p, income: 65_000 })
  const retirementRate = p.autoRate ? Math.min(1, retirement.ordinary + retirement.stateRate) : p.retirementRate
  const earnedIncome = p.autoEarned ? p.income : p.earnedIncome
  const magi = p.autoMagi ? p.income : p.magi
  const { yearEnds: annual, rates, eligibility, ranking, saleLabel } = projectAccounts(rules, { ...p, earnedIncome, magi, retirementRate })
  const last = annual.at(-1)!
  const best = ranking[0]
  const leader = ranking.filter(k => Math.abs(last[k]! - last[best]!) < .005).map(k => accountNames[k]).join(' / ')
  const theoretical = p.accountMode === 'theoretical'
  const series = Object.fromEntries(ranking.map(key => [key, accountNames[key]]))
  const curve = annual.map(x => ({ ...x, year: '第' + x.year + '年' }))
  const confirm = (key: 'employerPlan' | 'spousePlan' | 'hdhp' | 'hsaEligible', label: string) =>
    <Choice label={label} value={p[key]} options={choices} onChange={answer => edit({ [key]: answer })}/>
  const used = (key: 'used401k' | 'usedIra' | 'usedRoth' | 'usedHsa', label: string) =>
    <Num label={label} unit="$" value={p[key]} onChange={n => edit({ [key]: n })}/>
  return <>
    <div className="rule-controls">
      <Choice label="供款模式" value={p.accountMode} options={{ actual: '实际可供款模式', theoretical: '理论同预算复利对照模式' }}
        onChange={value => edit({ accountMode: value === 'theoretical' ? value : 'actual' })}/>
      <Choice label="变现口径" value={p.saleMode} options={saleLabels}
        onChange={value => edit({ saleMode: value === 'longTerm' ? value : 'yearEnd' })}/>
      {theoretical && <strong role="alert">{theoryNotice}</strong>}
    </div>
    <Planner
      presets={<>
        <button onClick={() => set(sample)}>加州 · 20 年定投</button>
        <button onClick={() => set({ ...sample, state: 'FL', years: 30 })}>佛州 · 30 年定投</button>
        <button onClick={() => set({ ...sample, recurring: false, family: true, years: 10 })}>家庭 · 单笔持有</button>
      </>}
      inputs={<>
        <Residence rules={rules} p={p} edit={edit} />
        <Num label="年度普通收入（含投入预算）" unit="$" value={p.income} onChange={income => edit({ income })}/>
        <Num label="每次税前预算" unit="$" value={p.budget} onChange={budget => edit({ budget })}/>
        {!theoretical && <>
          <Choice label="应税账户资金来源" value={p.funding} options={{ wages: '税前工资扣税后投入', savings: '使用既有税后储蓄投入（而非税前工资）' }}
            onChange={value => edit({ funding: value === 'savings' ? value : 'wages' })}/>
          <Num label="合格劳动报酬（Earned Compensation）" unit="$" value={earnedIncome}
            onChange={value => edit({ earnedIncome: value, autoEarned: false })}/>
          <Num label="调整后总收入（MAGI）" unit="$" value={magi} onChange={value => edit({ magi: value, autoMagi: false })}/>
          <p>劳动报酬和 MAGI 在单独修改前跟随普通收入。请按本人事实分别核对，夫妻合报请填家庭 MAGI。</p>
          <Num label="供款年度年龄" value={p.age} max={120} step={1} onChange={age => edit({ age })}/>
          {confirm('employerPlan', '参加雇主退休计划（401(k)）')}
          {p.status === 'mfj' && confirm('spousePlan', '配偶参加雇主退休计划')}
          {used('used401k', '401(k) 当年已占用递延额')}
          {used('usedIra', 'Traditional IRA 当年已供款')}
          {used('usedRoth', 'Roth IRA 当年已供款')}
          {confirm('hdhp', '具备合格高免赔额医保（HDHP）')}
          {confirm('hsaEligible', '无冲突保险、未参保 Medicare 且非他人受抚养人')}
          <Num label="HSA 月初合格覆盖月数" value={p.coveredMonths} max={12} step={1} onChange={coveredMonths => edit({ coveredMonths })}/>
          <Check label="采用家庭 HSA 限额" checked={p.family} onChange={family => edit({ family })}/>
          {used('usedHsa', 'HSA 已占用额（含雇主及家庭共用）')}
          <Num label="提取年龄" value={p.withdrawalAge} max={120} onChange={withdrawalAge => edit({ withdrawalAge })}/>
          <Num label="提取时 Roth IRA 已满纳税年度" value={p.rothYears} max={120} step={1} onChange={rothYears => edit({ rothYears })}/>
          <Choice label="HSA 提取用途" value={p.hsaUse} options={{ medical: '合格医疗支出', other: '其他用途', unknown: '待确认' }}
            onChange={value => edit({ hsaUse: value as typeof p.hsaUse })}/>
        </>}
        <Check label="每年年初投入相同预算" checked={p.recurring} onChange={recurring => edit({ recurring })}/>
        <MarketInputs p={p} edit={edit} />
        <Rate label="退休时普通所得税率（含州税）" value={retirementRate} onChange={value => edit({ autoRate: false, retirementRate: value })}/>
      </>}
      metrics={best ? [
        [(theoretical ? '理论 · ' : '') + leader + ' 期末最高', usd(last[best]!)],
        ['参与比较', ranking.length + ' 个账户'],
        ...(last.taxable === undefined ? [] : [['应税账户期末', usd(last.taxable)], ['应税账户期末利得税', usd(last.taxableExitTax!)]] as [string,string][]),
      ] : []}
      basis={<>
        <a className="underline" href="https://www.irs.gov/taxtopics/tc409" target="_blank" rel="noreferrer">IRS Topic 409</a> ·
        <a className="underline" href="https://www.irs.gov/publications/p544" target="_blank" rel="noreferrer"> Publication 544</a> ·
        <a className="underline" href="https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-401k-and-profit-sharing-plan-contribution-limits" target="_blank" rel="noreferrer"> 401(k) 限额</a> ·
        <a className="underline" href="https://www.irs.gov/publications/p590a" target="_blank" rel="noreferrer"> IRA 供款与抵扣</a> ·
        <a className="underline" href="https://www.irs.gov/publications/p590b" target="_blank" rel="noreferrer"> IRA 提取</a> ·
        <a className="underline" href="https://www.irs.gov/publications/p969" target="_blank" rel="noreferrer"> HSA 资格</a>
        {p.status === 'hoh' && <HouseholdSources rules={rules}/>}
      </>}
      warning="仅比较常规 401(k)、全额抵扣的 Traditional IRA、合规提取的 Roth IRA 及医疗用途 HSA。配偶 IRA、401(k) 追加供款、提前提取例外及部分抵扣另核。"
    >
      <p className="rule-alert">{saleLabel}。{theoretical ? theoryNotice : '仅通过资格和资金检查的方案参与排名。'}
        {!theoretical && p.funding === 'savings' && '应税账户按同额既有税后储蓄投入，不扣入金税，资金成本与税前预算不同。'}</p>
      {!best && <p role="status">暂无可排名账户，请核对下列条件。</p>}
      <section className="surface account-decisions">
        <h3>{theoretical ? '理论期末对照' : '供款资格与期末净额'}</h3>
        {(Object.keys(accountNames) as Account[]).map(key => {
          const d = eligibility[key]
          return <div key={key} data-account={key} data-status={d.status}>
            <b>{accountNames[key]}</b>
            <strong>{d.status === 'available' ? usd(last[key]!) : d.status === 'blocked' ? '不可按本预算供款' : '待核 · 暂停比较'}</strong>
            <small>{d.remaining !== null && '可用额度 ' + usd(d.remaining) + ' · '}{d.reason}</small>
          </div>
        })}
      </section>
      {best && <Chart title={'税后净额 · ' + saleLabel} kind={curve.length === 1 ? 'bar' : 'line'} x="year" data={curve} series={series}/>}
      {best && <Details rows={[
        [accountNames[best] + ' 累计税款', usd(last.taxes[best]!)],
        ['税款占税前终值', last.gross > 0 ? pct(last.taxes[best]! / last.gross) : '—'],
        ...(last.taxable !== undefined && (theoretical || p.funding === 'wages') ? [
          ['最大净值增量', usd(last[best]! - last.taxable)],
          ['较应税账户少缴', usd(last.taxes.taxable! - last.taxes[best]!)],
        ] as [string,string][] : []),
      ]}/>}
      {last.taxable !== undefined && <>
        <Details rows={[
          ['每次应税入金', usd(annual[0].deposited!)], ['累计股息税', usd(last.taxableDividendTax!)],
          ['短期盈亏 STCG', usd(last.shortGain!)], ['长期盈亏 LTCG', usd(last.longGain!)],
          ['变现增量税（含适用 NIIT）', usd(last.taxableExitTax!)], ['应税账户累计税款', usd(last.taxes.taxable!)],
        ]}/>
        <details className="surface account-decisions"><summary>期末税批明细 · {saleLabel}</summary>
          {last.lots?.map(lot => <div key={lot.acquired}><b>{lot.acquired} · {lot.kind === 'deposit' ? '入金' : '股息再投'}</b>
            <span>{lot.term} {usd(lot.gain)}</span><small>{lot.shares.toFixed(6)} 份 · 成本 {usd(lot.basis)}</small></div>)}
        </details>
      </>}
      {last.hsa !== undefined && <p>HSA 州税损耗 {usd(last.hsaStateDrag!)}，含股息税 {usd(last.hsaDividendTax!)} 及少投入的复利影响。</p>}
      {last.hsa !== undefined && !rules.states[p.state].hsaStateTaxConformity &&
        <p>{p.state} 的历史口径不承认联邦 HSA 优惠，已计入投入、股息与变现环节州税。</p>}
      <p>工资预算对应联邦税率 {pct(rates.ordinary)}，州及地方税率 {pct(rates.stateRate)}。退休税率默认按普通收入 {usd(65_000)} 估算。
        多年对照固定所选年度税档、资格、可用额度与提取条件，假设每年可重复同一投入。各年为独立估值，未实际卖出。
        年末合格股息扣税后再投，变现盈亏分类互抵，未模拟洗售或剩余净亏损抵税。长期假设固定收益，所有批次均视作已持有超过一年。</p>
    </Planner>
  </>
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
    basis={<>IRC §871 · <Authority id="us-treasury-treaties" label="IRS 协定目录"/> · <a className="underline" href="https://www.irs.gov/instructions/i706na" target="_blank" rel="noreferrer">Form 706-NA</a></>}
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
    case 'us-equity-comp': return <UsEquity rules={rules}/>
    default: return <Investments rules={rules}/>
  }
}
