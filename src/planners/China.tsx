import { usePlannerPeriod } from './plannerPeriod'
import { cnRule } from '../engines/ruleResolver'
import { Citation } from './PlannerSources'
import OwnerTransfer from './OwnerTransfer'
import { compatible, usePlannerDraft } from './usePlannerDraft'
import { Amount } from './Amount'
import { scaled } from '../engines/fen'
import { type ComponentProps } from 'react'
import { useSearchParams } from 'react-router-dom'
import { type CnRules } from '../data'
import {
  aShareDividend, compareEntities, coupleAllocation, entityCurve, entityVat, equityIncentive,
  foreignTaxCredit, housingRental, salaryBonus, secondHandHousing, sideSettlement,
  type CoupleInput, type EntityInput, type SalaryInput, type SideInput,
} from '../engines/cnTaxEngine'
import { ordinarySale, transactions, vatForPeriod, vatPolicy, type Frequency, type Transaction } from '../engines/cnVat'
import { VatReferences } from '../VatReferences'
import { Chart, Check, Choice, Details, Num, Planner } from './Kit'
import { money, pct } from './format'

type Props = { rules: CnRules }
type Options = Omit<ComponentProps<typeof Num>, 'label' | 'value' | 'onChange'>
type NumericKeys<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T]
type Rows = ComponentProps<typeof Details>['rows']
const rate = (tax: number, gross: number) => gross > 0 ? pct(tax / gross) : '—'
const percentage = (value: number) => Number((value * 100).toFixed(8))

function useForm<T extends object>(initial: T, slot='main', rawFields?: readonly string[]) {
  const [v, set] = usePlannerDraft(slot,initial,rawFields && (saved => compatible(initial,saved,rawFields)))
  function change(patch: Partial<T>) {
    set(prev => ({ ...prev, ...patch }))
  }
  function num(key: NumericKeys<T>, label: string, options: Options = {}) {
    return <Num label={label} value={Number(v[key])} unit="元" {...options}
      onChange={n => set(prev => ({ ...prev, [key]: n }))}/>
  }
  return { v, set, change, num }
}

function amountError(raw: string | number, max?: number) {
  const text = String(raw).trim()
  if (!text) return '待填写，请输入金额。没有金额时请填 0。'
  if (text.startsWith('-')) return '金额不能为负数。'
  const fen = scaled(text)
  if (fen === null || !Number.isSafeInteger(Number(fen)) || scaled(Number(text).toFixed(2)) !== fen) {
    return '请输入有效金额，最多保留两位小数。'
  }
  if (max !== undefined && Number(text) > max) return '金额不能超过 ' + max.toLocaleString('zh-CN') + ' 元。'
}

function Salary({ rules }: Props) {
  const r = { ...rules.annualBonusSeparate, enabled: cnRule(rules, 'exp-cn-bonus').applicable }
  const first = r.cliffThresholds[0]
  const scenario = { total: 320_000, bonus: 80_000, insurance: 24_000, special: 12_000, pension: 0, other: 0 }
  type Draft = Record<keyof SalaryInput, string | number>
  const { v, set, change } = useForm<Draft>(scenario, 'main', Object.keys(scenario))
  const pension = rules.personalPension
  const errors = {
    total: amountError(v.total), bonus: r.enabled ? amountError(v.bonus) : undefined,
    insurance: amountError(v.insurance), special: amountError(v.special),
    pension: amountError(v.pension, pension.annualCap), other: amountError(v.other),
  }
  if (r.enabled && !errors.total && !errors.bonus && Number(v.bonus) > Number(v.total)) {
    errors.total = '含奖年薪不能低于当前年终奖。'
    errors.bonus = '年终奖不能超过含奖年薪，请核对两项金额。'
  }
  const amount = (key: keyof Draft, label: string, sliderMax?: number) =>
    <Amount label={label} raw={v[key]} change={value => change({ [key]: value })}
      error={errors[key]} sliderMax={sliderMax}/>
  const presets = <>
      <button onClick={() => set(scenario)}>月薪 2 万＋奖金 8 万</button>
      <button onClick={() => set({ ...scenario, total: 156_000 + first + 1, bonus: first + 1 })}>奖金刚超首档 1 元</button>
      <button onClick={() => set({ ...scenario, total: 650_000, bonus: 160_000, pension: pension.annualCap })}>高薪＋缴满养老金</button>
    </>
  const inputs = <>
      {amount('total', '年薪总额（含奖金）')}
      {r.enabled ? amount('bonus', '其中，当前年终奖', errors.total ? undefined : Number(v.total)) : <p>当前规则已关闭奖金单独计税。</p>}
      {amount('insurance', '个人三险一金 · 全年')}
      {amount('special', '专项附加扣除 · 全年')}
      {amount('pension', '个人养老金缴存', pension.annualCap)}
      {amount('other', '其他合法扣除')}
    </>
  const common = {
    inputs, presets, basis: <><Citation id="cn-2023-30"/> · <Citation id="cn-2024-21"/></>,
    warning: !r.enabled ? '暂停奖金单独路径，仅按合并计税估算。' : '奖金单独计税每人每年限用一次。须由单位按真实薪酬方案发放，不可在申报时自行改写收入性质。',
  }
  if (Object.values(errors).some(Boolean)) return <Planner {...common} metrics={[]}>
    <p role="status" className="rule-alert">待修正。请核对标出的金额，修正后恢复测算。</p>
  </Planner>
  const total = Number(v.total)
  const result = salaryBonus({
    total, bonus: r.enabled ? Number(v.bonus) : 0, insurance: Number(v.insurance),
    special: Number(v.special), pension: Number(v.pension), other: Number(v.other),
  }, rules)
  const { current, optimal, combined } = result
  return <Planner {...common}
    metrics={!r.enabled ? [['合并计税估算', money(combined.tax)]] : [
      ['当前方案个税', money(current.tax)], ['最优方案个税', money(optimal.tax)],
      ['较当前节税', money(result.saving)], ['最优有效税率', rate(optimal.tax, total)],
    ]}
  >
    {r.enabled && <Details rows={[
      ['建议全年工资', money(optimal.salary)], ['建议年终奖', money(optimal.bonus)],
      ['全部并入个税', money(combined.tax)], ['当前奖金单独税额', money(current.separateTax)],
    ]}/>}
    {r.enabled && total > 0 && <Chart title="奖金分配对全年税额的影响" data={result.curve} x="bonus"
      marker={{ x: optimal.bonus, label: '最优' }} series={{ tax: '全年个税', separateTax: '奖金个税' }}/>}
    {r.enabled && <p>横轴为奖金金额，年薪总额保持不变。奖金刚超过临界点时，整笔奖金适用更高税率。若多个拆分方案税额相同，优先显示奖金较低的一组。</p>}
    <Details rows={[
      ['养老金实际抵扣', money(result.pension)], ['当期节税', money(result.pensionSaving)],
      ['领取本金税负 ' + pct(pension.withdrawalTaxRate), money(result.withdrawalTax)],
      ['养老金净税收收益', money(result.netPensionBenefit)],
    ]}/>
    <p>分别优化缴存前后的工资与奖金，比较两者税额。领取税负仅按本金估算，未计投资收益、锁定期及资金时间价值。</p>
  </Planner>
}

function Couple({ rules }: Props) {
  const scenario: CoupleInput = { taxableA: 90_000, taxableB: 360_000, children: 1, infants: 1, loan: 'single', medical: 0 }
  const { v, set, num, change } = useForm(scenario)
  const { allA, allB, optimal, allocation, saving, total } = coupleAllocation(v, rules)
  const r = rules.specialAdditionalDeductions
  const rows: Rows = allocation.map(item => [item.name, '甲 ' + pct(item.shareA) + ' · 乙 ' + pct(1 - item.shareA)])
  return <Planner
    presets={<>
      <button onClick={() => set(scenario)}>双职工二孩</button>
      <button onClick={() => set({ ...scenario, taxableA: 48_000, taxableB: 48_000, infants: 0, loan: 'none' })}>双方收入相近</button>
      <button onClick={() => set({ ...scenario, taxableA: 380_000, taxableB: 130_000, loan: 'both', medical: 84_000 })}>婚前各购房＋大病</button>
    </>}
    inputs={<>
      {num('taxableA', '甲方年应纳税所得额')}
      {num('taxableB', '乙方年应纳税所得额')}
      <p>填入扣除基本费用、三险一金及其他固定扣除后的余额，暂不扣除下列项目。</p>
      {num('children', '子女教育人数', { step: 1, max: 20, unit: '人' })}
      {num('infants', '婴幼儿照护人数', { step: 1, max: 20, unit: '人' })}
      <Choice label="首套住房贷款" value={v.loan} onChange={loan => change({ loan: loan as CoupleInput['loan'] })}
        options={{ none: '无可扣除贷款', single: '一套符合条件', both: '婚前双方各有一套' }}/>
      {num('medical', '一人大病医疗目录内自付')}
    </>}
    metrics={[
      ['甲全扣家庭税', money(allA.tax)], ['最优家庭税', money(optimal.tax)],
      ['较甲全扣节税', money(saving)], ['家庭税额占比', rate(optimal.tax, v.taxableA + v.taxableB)],
    ]}
    basis={<><Citation id="cn-gf-2023-13"/> · <a className="underline" href="https://app.www.gov.cn/govdata/gov/201812/22/433342/article.html" target="_blank" rel="noreferrer">《个人所得税专项附加扣除暂行办法》</a></>}
    warning="同一子女同一月份不可重复填报教育与照护。贷款利息与住房租金不得同时扣除，年度内不得随意变更分配方式。"
  >
    <Details rows={[['可分配合计', money(total)], ...rows, ['甲方扣除', money(optimal.deductionA)], ['乙方扣除', money(optimal.deductionB)]]}/>
    <Chart title="各方案家庭个税分布" kind="bar" x="name" series={{ taxA: '甲方个税', taxB: '乙方个税' }}
      data={[{ name: '甲全扣', ...allA }, { name: '乙全扣', ...allB }, { name: '最优分配', ...optimal }]}/>
    <p>子女和房贷均假定符合全年扣除条件。大病医疗按一名患者全年自付超过 {money(r.seriousIllnessDeductible)} 的部分计算，上限 {money(r.seriousIllnessCap)}，由一方扣除。家庭税额占比以分配前双方应纳税所得额之和为基数。</p>
  </Planner>
}

function Entity({ rules }: Props) {
  const vat = rules.smallScaleVat
  const cit = rules.smallLowProfitEnterprise
  type Draft = Omit<Required<EntityInput>, 'revenue'> & {
    mode: Frequency | 'annual'; period: number; revenue: number | string; sales: number | string
  }
  const scenario: Draft = {
    revenue: 350_000, salary: 0, costRate: 0.1, soleFees: 3000, companyFees: 12_000, peakShare: 0.25,
    year: rules.taxYear, transaction: ordinarySale.transaction, mode: 'annual', period: 1, sales: '',
  }
  const { v, set, num, change } = useForm(scenario, 'main', ['revenue', 'sales'])
  usePlannerPeriod(v.year)
  const monthly = v.mode === 'monthly'
  const error = amountError(v.mode === 'annual' ? v.revenue : v.sales, vat.annualSmallScaleLimit)
  const presets = <>
      <button onClick={() => set(scenario)}>年入 35 万自由职业者</button>
      <button onClick={() => set({ ...scenario, salary: 260_000, revenue: 800_000, peakShare: 0.5 })}>旺季集中收款</button>
      <button onClick={() => set({ ...scenario, revenue: 3_500_000, costRate: 0.03 })}>公司利润临界点</button>
    </>
  const inputs = <>
    <Choice label="增值税所属年度" value={String(v.year)} options={{2023:'2023',2024:'2024',2025:'2025',2026:'2026',2027:'2027',2028:'2028 · 待复核'}}
      onChange={year => change({ year: Number(year) })}/>
    <Choice label="申报周期与测算范围" value={v.mode}
      options={{ annual: '按季申报 · 全年身份对比', quarterly: '按季申报 · 单季核算', monthly: '按月申报 · 单月核算' }}
      onChange={mode => change({ mode: mode as typeof v.mode, period: 1, sales: '' })}/>
    <Choice label="交易类型" value={v.transaction} options={transactions}
      onChange={transaction => change({ transaction: transaction as Transaction })}/>
    {v.mode === 'annual' ? <>
      <Amount label="全年不含税销售额" raw={v.revenue} error={error} change={revenue => change({ revenue })}
        step={0.01} sliderMax={vat.annualSmallScaleLimit}/>
      {num('salary', '已有税前年薪')}
      <Num label="可凭票扣除的成本率" unit="%" max={100} value={percentage(v.costRate)} onChange={n => change({ costRate: n / 100 })}/>
      {num('soleFees', '个体户年度运营与记账费')}
      {num('companyFees', '公司年度运营与记账费')}
      <Num label="最高季度收入占比" unit="%" min={25} max={100} slider value={percentage(v.peakShare)} onChange={n => change({ peakShare: n / 100 })}/>
      <p>按最高季度占比估算，其余三季均分，尾差按分分配。仅增值税按所选年度切换，其他税种采用本站 {rules.taxYear} 年参数。</p>
    </> : <>
      <Choice label="所属期" value={String(v.period)} onChange={period => change({ period: Number(period) })}
        options={Object.fromEntries(Array.from({ length: monthly ? 12 : 4 }, (_, i) => [i + 1, (i + 1) + (monthly ? ' 月' : ' 季度')]))}/>
      <Amount label={monthly ? '当月不含税销售额' : '当季不含税销售额'} raw={v.sales} error={error}
        step={0.01} change={sales => change({ sales })}/>
      <p>填写该期全部不含税销售额。单期核算不推算全年收入或净到手。</p>
    </>}
    <p>仅限小规模纳税人、普通应税交易、仅开普票、符合减征且无其他增值税优惠。</p>
  </>
  const basis = <><VatReferences rules={rules} charges/><br/>{rules.individualBusiness.docNumber} · 《企业所得税法》</>
  const warning = '雇佣工资不得伪装成经营所得。禁止虚开发票或拆分主体套用优惠。公司薪酬须与真实工作匹配，分红需满足法定条件。'
  const common = { presets, inputs, basis, warning }
  if (error) return <Planner {...common} metrics={[]}>
    <p role="status" className="rule-alert">测算已暂停。请核对不含税销售额，填入有效金额后恢复测算。</p>
  </Planner>
  const annual = { ...v, revenue: Number(v.revenue) }
  const assessment = v.mode === 'annual' ? entityVat(annual, rules) : vatForPeriod({
    ...ordinarySale, transaction: v.transaction, sales: Number(v.sales), year: v.year, frequency: v.mode, index: v.period,
  }, rules)
  if (!assessment.ok) return <Planner {...common} metrics={[]}>
    <p role="alert" className="rule-alert">{assessment.reason}</p>
  </Planner>
  const policy = 'periods' in assessment ? assessment.periods[0].policy : assessment.policy
  const explanation = <p className="rule-alert"><strong>{v.year} 年 · 按{monthly ? '月' : '季'}申报</strong>　
    {policy.taxableWhen === '>=' ? '未达到起征点免征，达到' : '不超过门槛免征，超过'} {money(policy.threshold)} 即全额按 {pct(policy.rate)} 计税。
    依据{policy.basis}。附加按综合 {pct(vat.surtaxCombinedRate)} 估算，月不超过 10 万元或季不超过 30 万元免两项教育附加，仅计城建税
    （按 {pct(Math.min(vat.cityMaintenanceRate, vat.surtaxCombinedRate))} 估算）。{policy.halfRelief && '六税两费减征 ' + pct(vat.sixTaxesTwoFeesReliefFactor) + '。'}请核对所在地税率。</p>
  if (!('periods' in assessment)) return <Planner {...common} metrics={[
    ['当期代收增值税', money(assessment.vat)], ['当期附加税费', money(assessment.surtax)],
    ['当期不含税销售额', money(assessment.sales)], ['增值税判断', assessment.taxable ? '全额计税' : '免征'],
  ]}>{explanation}</Planner>
  const result = compareEntities(annual, rules)
  const { personal, sole, company } = result
  const { optimal, allDividend } = company
  const { curve, breakEven } = entityCurve(annual, rules)
  const best = Math.max(personal.net, sole.net, optimal.net)
  const bestName = best === personal.net ? '个人' : best === sole.net ? '个体户' : '公司'
  const bestTax = best === personal.net ? personal.tax : result.surtax + (best === sole.net ? sole.tax : optimal.tax)
  return <Planner {...common}
    metrics={[
      ['个人净到手', money(personal.net)], [bestName + '最高净到手', money(best)],
      ['较个人增加', money(best - personal.net)], ['最优路径税负率', rate(bestTax, annual.revenue)],
    ]}
  >
    <p className="rule-alert">年度切换仅变更增值税所属期（{v.year} 年），其余税种继续沿用 {rules.taxYear} 年规则参数。</p>
    <Details rows={[
      ['经营主体代收增值税', money(result.vat)], ['经营主体附加税费', money(result.surtax)],
      ['个人新增个税', money(personal.tax)], ['个体户净到手', money(sole.net)],
      ['公司最优净到手', money(optimal.net)], ['个体户首次胜过个人', breakEven === null ? '图示上限内未出现' : '年入 ' + money(breakEven)],
    ]}/>
    {explanation}
    <div className="table-shell" tabIndex={0} role="region" aria-label="分季增值税估算">
      <table className="atlas-table">
        <thead><tr><th>估算期</th><th>不含税销售额</th><th>代收增值税</th><th>附加税费</th></tr></thead>
        <tbody>{result.periods.map((p, i) => <tr key={i}><th scope="row">{i ? '其余季 ' + i : '最高季'}</th>
          <td>{money(p.sales)}</td><td>{money(p.vat)}</td><td>{money(p.surtax)}</td></tr>)}</tbody>
      </table>
    </div>
    <p className="rule-alert">个人路径仅算新增综合个税，不含自然人代开增值税、附加与核定征收。各路径未按全税费统一核算。</p>
    <p>可迁移年度、销售额和有票成本。完整薪酬、社保、公积金、利润分配、现金流与公司法第 225 条约束以四方案为准。</p>
    <OwnerTransfer year={v.year} revenue={annual.revenue} costRate={v.costRate} rules={rules}/>
    <Chart title="年销售额与各路径净到手" data={curve} x="revenue" series={{ personal: '个人劳务', sole: '个体户', company: '一人公司' }}
      marker={breakEven !== null && curve.length > 0 && breakEven >= curve[0].revenue ? { x: breakEven, label: '拐点' } : undefined}/>
    <p>横轴为全年不含税销售额。转为个体户后，净到手首次超过个人的收入按整元计算。跨过增值税起征点后优势可能再次变化。</p>
    <Details rows={[
      ['个体户经营所得税', money(sole.tax)], ['其中已减免', money(sole.relief)],
      ['公司不发薪时利润', money(result.profit)], ['不发薪时企业所得税', money(allDividend.cit.tax)],
      ['建议年薪', money(optimal.salary) + ' · 简化理论上限（未计社保公积金、法定公积金及合理薪酬真实性核查）'], ['新增工资个税', money(optimal.salaryTax)],
      ['发薪后企业所得税', money(optimal.cit.tax)], ['税后可分红', money(optimal.dividend)],
      ['分红个税', money(optimal.dividendTax)], ['比全分红节税', money(company.saving)],
    ]}/>
    {allDividend.cit.resolution.applicable ? <p><strong>{allDividend.cit.overCap ? '未发薪利润已越过小微门槛。' : '小微临界点。'}</strong>
      假定行业、人数及资产均符合条件。利润超过 {money(cit.taxableIncomeCap)} 后，整笔利润税率从 {pct(cit.effectiveCitRate)} 跳至 {pct(cit.standardCitRate)}。发薪后利润为 {money(optimal.remaining)}。</p> : <p>{allDividend.cit.note}</p>}
    <p>另三季收入均分。经营主体按小规模普票、查账征收模拟，增值税价外收取并缴纳，净额和税负率仅计所得税、附加。个人路径只算新增综合个税。均扣除相同现金成本，运营费另计。未计额外社保和法定公积金。</p>
  </Planner>
}

function Side({ rules }: Props) {
  const scenario = {
    salary: 96_000, deductions: 20_000, labor: 10_000, laborCount: 6,
    manuscript: 0, manuscriptCount: 1, royalty: 0, royaltyCount: 1,
    actual: false, withheld: 0,
  }
  const { v, set, num, change } = useForm(scenario)
  const payments: SideInput['payments'] = [
    { type: 'labor', amount: v.labor, count: v.laborCount },
    { type: 'manuscript', amount: v.manuscript, count: v.manuscriptCount },
    { type: 'royalty', amount: v.royalty, count: v.royaltyCount },
  ]
  const result = sideSettlement({ salary: v.salary, deductions: v.deductions, payments, salaryPrepaid: v.actual ? v.withheld : undefined }, rules)
  const { prepaid, taxDue, refund, items } = result
  const gross = payments.reduce((sum, p) => sum + p.amount * p.count, v.salary)
  const count = { step: 1, min: 1, unit: '次' }
  return <Planner
    presets={<>
      <button onClick={() => set(scenario)}>工资＋兼职劳务</button>
      <button onClick={() => set({ ...scenario, salary: 0, deductions: 0, labor: 0, manuscript: 9000, manuscriptCount: 5, royalty: 20_000 })}>自由撰稿人</button>
      <button onClick={() => set({ ...scenario, salary: 750_000 })}>高薪兼课</button>
    </>}
    inputs={<>
      {num('salary', '全年工资薪金')}
      {num('deductions', '全年扣除（不含基本费用）')}
      <Check label="手动填写工资已预扣税额" checked={v.actual} onChange={actual => change({ actual })}/>
      {v.actual && num('withheld', '工资已预扣税额')}
      {num('labor', '单次劳务报酬')}{num('laborCount', '劳务次数', count)}
      {num('manuscript', '单次稿酬')}{num('manuscriptCount', '稿酬次数', count)}
      {num('royalty', '单次特许权使用费')}{num('royaltyCount', '特许权支付次数', count)}
    </>}
    metrics={[
      ['全年已预扣', money(prepaid)], ['汇算应纳税额', money(taxDue)],
      [refund >= 0 ? '预计退税' : '预计补税', money(Math.abs(refund))], ['有效税率', rate(taxDue, gross)],
    ]}
    basis={<><Citation id="cn-iit-law"/> · <Citation id="cn-sta-2018-61"/></>}
    warning="同一项目连续取得的收入需按规定合并，不得拆分付款以规避预扣义务。退补差额未考虑特殊免办汇算情形。"
  >
    <Chart title="预扣与汇算对比" kind="bar" data={[{ name: '全年预扣', tax: prepaid }, { name: '汇算应纳', tax: taxDue }]} x="name" series={{ tax: '税额' }}/>
    <Details rows={[
      ['工资预扣', money(result.salaryTax)], ['劳务预扣', money(items[0].prepayment)],
      ['稿酬预扣', money(items[1].prepayment)], ['特许权使用费预扣', money(items[2].prepayment)],
      ['计入汇算的副业收入额', money(result.sideIncome)],
    ]}/>
    <p>各类收入以相同单次金额重复支付估算。工资默认按全年单独计算的个税预扣，有实际数据时请手动填写。次年 3 至 6 月办理汇算，退税是预扣与应纳税额的差额。</p>
  </Planner>
}

function Dividends({ rules }: Props) {
  const r = rules.propertyAndInvestment.aShareDividendRates
  const { v, num, set } = useForm({ dividend: 15_000, months: 6 },'dividends')
  const result = aShareDividend(v.dividend, v.months, rules)
  const data = [
    { name: '≤' + r.shortHoldingMonths + ' 个月', rate: r.underOneMonth },
    { name: '中期', rate: r.oneMonthToOneYear },
    { name: '>' + r.mediumHoldingMonths + ' 个月', rate: r.overOneYear },
  ].map(row => ({ name: row.name, tax: row.rate * v.dividend }))
  return <Planner
    presets={<>
      <button onClick={() => set({ dividend: 5000, months: 0.5 })}>短期持股</button>
      <button onClick={() => set({ dividend: 15_000, months: 6 })}>持股半年</button>
      <button onClick={() => set({ dividend: 50_000, months: 24 })}>持股两年</button>
    </>}
    inputs={<>
      {num('dividend', '税前股息红利')}
      {num('months', '持股时长', { unit: '个月' })}
      <p>按实际持股期间填写，可输入小数。中期指超过 {r.shortHoldingMonths} 个月、不超过 {r.mediumHoldingMonths} 个月。</p>
    </>}
    metrics={[
      ['本次股息个税', money(result.tax)], ['长期持股税额', money(data[2].tax)],
      ['税后股息', money(result.net)], ['适用税率', pct(result.rate)],
    ]}
    basis={<Citation id="cn-2015-101"/>}
    warning="适用于境内公开发行和转让市场取得的上市公司股票。限售股等特殊情形需另行复核，交易时点还应考虑市场风险。"
  >
    <Chart title="不同持有期的股息税额" data={data} kind="bar" x="name" series={{ tax: '股息个税' }}/>
  </Planner>
}

function Equity({ rules }: Props) {
  const { v, num, set } = useForm({ taxable: 300_000, award: 100_000 },'equity')
  const eligibility = cnRule(rules, 'exp-cn-equity')
  if (eligibility.status === 'pending_review') return <p className="rule-alert">{eligibility.reason}</p>
  const r = equityIncentive(v.taxable, v.award, rules)
  return <Planner
    presets={<>
      <button onClick={() => set({ taxable: 300_000, award: 100_000 })}>股权激励 10 万</button>
      <button onClick={() => set({ taxable: 560_000, award: 600_000 })}>大额集中行权</button>
    </>}
    inputs={<>
      {num('taxable', '综合应纳税所得额（不含激励）')}
      {num('award', '符合条件的全年激励所得')}
      <p>按全年合计的应纳税所得额填写。工资已扣除基本费用及其他合法扣除，激励不得重复扣减。</p>
    </>}
    metrics={!r.resolution.applicable ? [['并入全年个税估算', money(r.combined)]] : [
      ['并入全年个税', money(r.combined)], ['当前规则个税', money(r.separate)],
      ['单独计税节税', money(r.saving)], ['激励实际税率', rate(r.separate - r.salaryTax, v.award)],
    ]}
    basis={<Citation id="cn-2023-25"/>}
    warning="仅适用符合规定条件的上市公司股权激励。一个纳税年度内多次取得的激励应合并计算，不得逐次套用低档税率。"
  >
    {r.resolution.applicable
      ? <Chart title="含工资的全年个税" kind="bar" data={[{ name: '并入综合所得', tax: r.combined }, { name: '单独计税', tax: r.separate }]} x="name" series={{ tax: '全年个税' }}/>
      : <p>{eligibility.reason} 当前规则已关闭股权激励单独计税，将全部并入综合所得估算。</p>}
  </Planner>
}

function Rental({ rules }: Props) {
  const initial = { rent: 6000, repairs: 1200, halfRelief: false, sublet: false, originalRent: 0, otherPaidTaxes: 0, otherSales: 0 }
  const [saved,set] = usePlannerDraft('rental',initial,raw=>compatible(initial,raw) || compatible({rent:0,repairs:0},raw))
  const v = { ...initial, ...saved }
  const change = (patch:Partial<typeof initial>) => set({...v,...patch})
  const num = (key:NumericKeys<typeof initial>,label:string) =>
    <Num label={label} value={v[key]} unit="元" onChange={n=>change({[key]:n})}/>
  const [month, setMonth] = usePlannerDraft('month',1,v=>Number.isInteger(v) && Number(v)>0 && Number(v)<=12)
  const r = rules.propertyAndInvestment.housingRental
  const selector = <Num label={rules.taxYear + ' 年所属月份'} value={month} min={1} max={12} step={1} onChange={setMonth}/>
  if (!vatPolicy({ year: rules.taxYear, frequency: 'monthly', index: month }, rules)) {
    return <Planner inputs={selector} presets={null} metrics={[]} basis={<VatReferences rules={rules}/>} warning="请核对本地参数。">
      <p role="alert">该月超出已核实或本地设定的适用期间，请复核住房租赁政策。</p>
    </Planner>
  }
  const result = housingRental(v.rent, v.repairs, rules, month, v)
  return <Planner
    presets={<>
      <button onClick={() => set({ ...initial, rent: 3500, repairs: 0 })}>月租 3500 元</button>
      <button onClick={() => set(initial)}>本月有修缮支出</button>
      <button onClick={() => set({ ...initial, rent: 120_000, repairs: 0 })}>高额月租</button>
    </>}
    inputs={<>
      {selector}
      {num('rent', '月均不含税住房租金')}
      {num('otherSales','当月其他计入起征点的不含税销售额')}
      <Check label="转租（非产权人）" checked={v.sublet} onChange={sublet=>change({sublet,halfRelief:false})}/>
      {v.sublet ? <>{num('originalRent','凭合同和合法凭据支付的本月原租金（含税）')}
        <p>按无产权转租人不负担房产税估算，代缴及特殊权属另核。</p></> :
        <Check label="符合自然人小规模条件并叠加六税两费减半" checked={v.halfRelief} onChange={halfRelief=>change({halfRelief})}/>}
      {num('otherPaidTaxes','已实缴其他相关税费（不含本次增值税、房产税和个税）')}
      {num('repairs', '当月可扣修缮费（含结转）')}
      <p>仅估算自然人出租住房，按当月合计销售额判断起征点，仅计算此笔租赁。一次收租按租赁期月均分摊。月销售额达到 {money(r.monthlyVatThreshold)} 时，按住房专门规则减按 {pct(r.reducedVatRate)} 计增值税。</p>
    </>}
    metrics={[
      ['查账三税合计', money(result.total)], ['核定综合参考', money(result.assessed)],
      ['当月修缮扣除', money(result.repairsDeducted)], ['查账税负率', rate(result.total, v.rent)],
    ]}
    basis={<><a className="underline" href={rules.smallScaleVat.transitionUrl} target="_blank" rel="noreferrer">财政部 税务总局公告2026年第10号第一条、第三条第（三）项第4点</a> · <a className="underline" href={rules.smallScaleVat.administrationUrl} target="_blank" rel="noreferrer">税务总局公告2026年第4号第二条</a> · <a className="underline" href="https://www.mof.gov.cn/gp/xxgkml/szs/200806/t20080624_2497130.htm" target="_blank" rel="noreferrer">财税〔2008〕24号</a></>}
    warning="修缮费须有真实凭证。核定综合征收率仅作地区参考，适用条件与计税方式由主管税务机关确定。"
  >
    <Chart title="查账税费构成" kind="bar" x="name" series={{ tax: '当月税额' }}
      data={[{ name: '增值税', tax: result.vat }, { name: '房产税', tax: result.propertyTax }, { name: '个人所得税', tax: result.iit }]}/>
    <Details rows={[
      ['当月增值税', money(result.vat)], ['房产税 ' + pct(result.propertyRate), money(result.propertyTax)],
      ['租赁个税 ' + pct(r.residentialIitRate), money(result.iit)], ['修缮费结转', money(result.repairsCarried)],
    ]}/>
    <p className="rule-alert">2023 年第 12 号 · {result.halfApplied?'已叠加房产税减半':'未叠加六税两费减半'}。{result.relief.reason}</p>
    <p>先扣房产税与其他实缴税费，再扣合规转租租金及自负修缮费。修缮费每月最多扣 {money(r.monthlyRepairCap)}，余款结转下月。余额 {money(result.afterCosts)}，
      不超过 {money(r.standardExpenseThreshold)} 减 {money(r.standardFlatDeduction)}，超过减 {pct(r.standardPercentDeduction)}，应税所得 {money(result.taxable)}。</p>
    <p>按属地据实核对征税区域、凭证与附加税费。三税合计不重复加计另填的实缴税费，核定参考按租金的 {pct(r.typicalComprehensiveRate)} 估算。</p>
  </Planner>
}

function Sale({ rules }: Props) {
  const r = rules.propertyAndInvestment.secondHandHousing
  const scenario = { price: 2_600_000, cost: 2_000_000, years: 1, onlyResidence: true, compareLegacy: false }
  const { v, num, set, change } = useForm(scenario,'sale')
  const result = secondHandHousing(v, rules)
  const legacy = v.compareLegacy ? secondHandHousing({ ...v, useLegacyRate: true }, rules) : null
  return <Planner
    presets={<>
      <button onClick={() => set(scenario)}>购入一年出售</button>
      <button onClick={() => set({ ...scenario, years: 3, onlyResidence: false })}>持有三年</button>
      <button onClick={() => set({ ...scenario, years: r.onlyResidenceExemptYears })}>满年限且唯一</button>
    </>}
    inputs={<>
      {num('price', '含税售价')}
      {num('cost', '原值及可扣除的合理税费')}
      {num('years', '购入并自用时长', { unit: '年' })}
      <Check label="家庭唯一生活用房" checked={v.onlyResidence} onChange={onlyResidence => change({ onlyResidence })}/>
      <Check label={'对比 2025 旧口径（' + pct(r.vatLegacyLevyRate) + '）'} checked={v.compareLegacy} onChange={compareLegacy => change({ compareLegacy })}/>
      <p>按 2026 年 1 月 1 日起施行的政策测算。个人出售购入不足 {r.vatExemptHoldingYears} 年的住房，按 {pct(r.vatLevyRate)} 全额计征增值税，满 {r.vatExemptHoldingYears} 年免征。</p>
    </>}
    metrics={[
      ['卖方增值税', money(result.vat)], ['据实个税', money(result.iit)],
      ['合计税款', money(result.total)], ['两税占售价', rate(result.total, v.price)],
    ]}
    basis={<>《个人所得税法》 · <a className="underline" href={r.vat2026Url} target="_blank" rel="noreferrer">{r.vat2026DocNumber}</a></>}
    warning="上述增值税政策不适用于个体工商户中的一般纳税人。据实扣除须具备合法凭证。核定仅作对照，不能自选较低税额，实际征收以房屋所在地主管税务机关为准。"
  >
    {legacy && <p className="rule-alert" role="status"><strong>2025 旧口径对照</strong>　{v.years >= r.vatExemptHoldingYears
      ? '两种口径均免征增值税，合计税款相同。'
      : <>同一售价下，增值税 {money(legacy.vat)}，据实个税 {money(legacy.iit)}，合计 {money(legacy.total)}。上方为 2026 年测算结果。</>}</p>}
    <Chart title="住房转让个人所得税对照" kind="bar" x="name" series={{ tax: '个人所得税' }}
      data={[{ name: '据实差额', tax: result.iit }, { name: '核定 ' + pct(r.typicalAssessedRate), tax: result.assessedLow }, { name: '核定 ' + pct(r.upperAssessedRate), tax: result.assessedHigh }]}/>
    <Details rows={[
      ['不含税价', money(result.netPrice)], ['转让正差额', money(result.gain)],
      ['适用增值税', v.years >= r.vatExemptHoldingYears ? '免征' : pct(result.rate)],
      ['据实个税税率', result.exempt ? '免征' : pct(r.iitNetGainRate)],
    ]}/>
    <p>假设购入后连续自用。自用满 {r.onlyResidenceExemptYears} 年且为家庭唯一生活用房时可免个税。未计附加税费。</p>
  </Planner>
}

function Foreign({ rules }: Props) {
  const scenario = { gains: 80_000, dividends: 20_000, paid: 2000, gainsB: 0, dividendsB: 0, paidB: 0, second: false }
  const { v, num, set, change } = useForm(scenario,'ftc')
  const entries = [{ country: '甲国', gains: v.gains, dividends: v.dividends, paid: v.paid }]
  if (v.second) entries.push({ country: '乙国', gains: v.gainsB, dividends: v.dividendsB, paid: v.paidB })
  const result = foreignTaxCredit(entries, rules)
  const income = result.countries.reduce((sum, c) => sum + c.income, 0)
  const rows: Rows = result.countries.flatMap<Rows[number]>(c => [
    [c.country + '抵免限额', money(c.limit)], [c.country + '可结转超额', money(c.carry)],
  ])
  return <Planner
    presets={<>
      <button onClick={() => set(scenario)}>境外股票与股息</button>
      <button onClick={() => set({ ...scenario, dividendsB: 10_000, paidB: 3000, second: true })}>两国所得与超额结转</button>
    </>}
    inputs={<>
      {num('gains', '甲国股票转让应税所得')}
      {num('dividends', '甲国税前股息')}
      {num('paid', '甲国可抵免实缴税款')}
      <Check label="另有乙国所得" checked={v.second} onChange={second => change({ second })}/>
      {v.second && <>
        {num('gainsB', '乙国股票转让应税所得')}
        {num('dividendsB', '乙国税前股息')}
        {num('paidB', '乙国可抵免实缴税款')}
      </>}
      <p>统一折算成人民币，填报符合抵免条件且未获退还的所得税性质税款。</p>
    </>}
    metrics={[
      ['抵免前个税', money(result.limit)], ['境内应补税', money(result.due)],
      ['实际抵免', money(result.credit)], ['境内补税率', rate(result.due, income)],
    ]}
    basis={<Citation id="cn-2020-3"/>}
    warning="居民个人须依法申报境外所得并保留完税证明。不同来源国的抵免余额不得互相冲抵。"
  >
    <Chart title="各国所得抵免与补税" kind="bar" x="country" data={result.countries} series={{ credit: '本期抵免', due: '应补税', carry: '超额结转' }}/>
    <Details rows={rows}/>
    <p>仅模拟境外股票转让和股息，按 {pct(rules.propertyAndInvestment.foreignIncomeIitRate)} 合并计算每个来源国的抵免限额。未计其他所得或往年结转。</p>
  </Planner>
}

function Property({ rules }: Props) {
  const panels = { 'A 股股息': Dividends, '股权激励': Equity, '住房出租': Rental, '二手房转让': Sale, '境外抵免 FTC': Foreign }
  const [params,setParams]=useSearchParams()
  const section=params.get('section')
  const [saved, select] = usePlannerDraft<keyof typeof panels>('panel','A 股股息',v=>typeof v==='string' && Object.hasOwn(panels,v))
  const name=section==='ftc'?'境外抵免 FTC':section==='rental'?'住房出租':saved
  const Panel = panels[name]
  return <>
    <div role="group" aria-label="财产与投资类型" className="mb-4 flex flex-wrap gap-2">
      {(Object.keys(panels) as (keyof typeof panels)[]).map(key =>
        <button key={key} aria-pressed={key === name} onClick={() => {
          select(key)
          if (section) {
            const next = new URLSearchParams(params)
            next.delete('section')
            setParams(next, {replace:true})
          }
        }}
          className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm hover:border-[var(--green)] aria-pressed:border-[var(--green)] aria-pressed:text-[var(--green)] aria-pressed:font-semibold">{key}</button>)}
    </div>
    <Panel rules={rules}/>
  </>
}

export default function China({ tool, rules }: Props & { tool: string }) {
  if (tool === 'cn-couple') return <Couple rules={rules}/>
  if (tool === 'cn-entity-switch') return <Entity rules={rules}/>
  if (tool === 'cn-side-income') return <Side rules={rules}/>
  if (tool === 'cn-property-invest') return <Property rules={rules}/>
  return <Salary rules={rules}/>
}
