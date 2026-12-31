import { usePlannerDraft } from './usePlannerDraft'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { BriefcaseBusiness, Building2, ChevronDown, House } from 'lucide-react'
import type { CnRules } from '../data'
import { cnRule } from '../engines/ruleResolver'
import { smartDefaults } from '../smartDefaults'
import { companyCarReference, housingFundBase, type SmartDiagnosticInput } from '../engines/cnSmartDiagnosticEngine'
import { Check, Choice, Num } from './Kit'
import { transactions } from '../engines/cnVat'
import { money, pct } from './format'

type Input = SmartDiagnosticInput
type Key<T> = { [K in keyof Input]-?: NonNullable<Input[K]> extends T ? K : never }[keyof Input]
type Props = { rules: CnRules, input: Input, update: (patch: Partial<Input>) => void, expanded: boolean }

function Group({ icon, title, children, initial = true }: {
  icon: ReactNode, title: string, children: ReactNode, initial?: boolean
}) {
  const [open, setOpen] = useState(initial)
  return <section className="surface smart-group">
    <h3><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      {icon}{title}<ChevronDown size={16} />
    </button></h3>
    {open && <div className="smart-fields">{children}</div>}
  </section>
}

function CarExpense({ rules, update }: Pick<Props, 'rules' | 'update'>) {
  const [price, setPrice] = usePlannerDraft('car-price',0)
  const [running, setRunning] = usePlannerDraft('car-running',0)
  const { annualDepreciation, withinImmediateCap, vat } = companyCarReference(price, rules)
  return <details className="smart-estimate">
    <summary>用购车价换算全年公务车支出</summary>
    <Num label="含税购置成本" value={price} unit="元" onChange={setPrice}/>
    <Num label="年度公务运维费" value={running} unit="元" onChange={setRunning}/>
    {price > 0 && <>
      <p>按完整年度、零残值直线折旧 {money(annualDepreciation)}，含税价中的增值税 {money(vat)} 未抵扣。
        {withinImmediateCap && '价格在一次性扣除限额内，另行核实适用条件。'}</p>
      <button className="smart-auto" onClick={() => update({ annualBusinessCarExpense: Number((annualDepreciation + running).toFixed(2)) })}>
        填入合计 {money(annualDepreciation + running)}
      </button>
    </>}
  </details>
}

export function SmartInputs({ rules, input: v, update, expanded }: Props) {
  const s = { ...smartDefaults, ...rules.smartPlanning }
  const rents = rules.specialAdditionalDeductions.housingRentMonthlyTiers
  function num(key: Key<number>, label: string,
    options: Partial<Omit<ComponentProps<typeof Num>, 'label' | 'onChange'>> = {}) {
    return <Num label={label} value={v[key] ?? 0} unit="元" {...options} onChange={n => {
      const patch: Partial<Input> = { [key]: n }
      if (key === 'childrenCount') patch.infantsCount = Math.min(n, v.infantsCount ?? 0)
      if (key === 'annualBusinessCarExpense' && v.annualPrivateCarLease !== undefined) {
        patch.annualPrivateCarLease = Math.min(n, v.annualPrivateCarLease)
      }
      update(patch)
    }}/>
  }
  function rate(key: Key<number>, label: string, min: number, max: number) {
    const value = Math.max(min, Math.min(max, v[key] ?? min))
    return <Num label={label} unit="%" value={Number((value * 100).toFixed(6))}
      min={min * 100} max={max * 100} onChange={n => update({ [key]: n / 100 })}/>
  }
  function check(key: Key<boolean>, label: string) {
    return <Check label={label} checked={!!v[key]} onChange={checked => update({ [key]: checked })}/>
  }
  function choice<K extends Exclude<Key<string>, 'transaction'>>(key: K, label: string, options: Record<Input[K], string>) {
    return <Choice label={label} options={options} value={v[key]} onChange={value => update({ [key]: value })}/>
  }
  return <aside aria-label="测算参数" className="smart-inputs">
    <Group icon={<BriefcaseBusiness size={17}/>} title="收入与工作结构">
      {num('annualSalary', '税前年薪（不含奖金）')}
      {num('annualBonus', '全年一次性奖金')}
      {num('sideBusinessIncome', '副业或独立经营年收入')}
      {check('hasIndependentBusiness', '有真实独立业务与多客户来源')}
      {v.hasIndependentBusiness && <Choice label="经营交易类型" value={v.transaction ?? 'ordinary_taxable_goods'}
        options={transactions} onChange={transaction => update({ transaction: transaction as Input['transaction'] })}/>}
      {v.hasIndependentBusiness && <p>仅估算小规模普通应税交易，按季度均分不含税销售额，假设仅开普票且满足减征条件。销售或出租不动产、转让土地使用权及其他特殊业务请另核。雇佣工资保持不变。</p>}
      {num('annualSocialSecurityPersonal', '个人三险一金实缴额')}
      {rate('currentHousingFundRate', '个人公积金缴存比例', s.housingFundMinRate, s.housingFundMaxRate)}
      {num('housingFundBaseMonthly', '公积金月缴存基数', {
        value: housingFundBase(v, rules), max: s.housingFundBaseMonthlyMax,
      })}
      {v.housingFundBaseMonthly !== undefined &&
        <button className="smart-auto" onClick={() => update({ housingFundBaseMonthly: undefined })}>恢复按年薪估算</button>}
      {check('hainanEligible', '符合海南自贸港人才优惠条件')}
      {v.hainanEligible && <p>按累计居住满 183 天、实住不少于 90 天、在琼实质工作且符合人才清单条件测算。官方截止 {cnRule(rules, 'exp-cn-hainan-15').officialTo}，适用状态以本次测算提示为准。</p>}
    </Group>
    <Group icon={<House size={17}/>} title="家庭与生活支出">
      {choice('housingMode', '住房扣除', { none: '无', rent: '租房', mortgage: '首套房贷', both: '租房与房贷择优' })}
      {(v.housingMode === 'rent' || v.housingMode === 'both') &&
        choice('cityTier', '租房城市档位', { tier1: '一档 · ' + rents.tier1 + ' 元/月',
          tier2: '二档 · ' + rents.tier2 + ' 元/月', tier3: '三档 · ' + rents.tier3 + ' 元/月' })}
      {num('monthlyHousingSpend', '每月房租或月供')}
      {num('childrenCount', '子女总人数', { unit: '人', step: 1, max: 4 })}
      {v.childrenCount > 0 && num('infantsCount', '其中不满 3 岁', { unit: '人', step: 1, max: v.childrenCount })}
      {choice('elderlyMode', '赡养老人', { none: '无', onlyChild: '独生子女', shared: '非独生 · 按分摊上限' })}
      {choice('continuingEduMode', '继续教育', { none: '无', degree: '学历教育', cert: '职业资格' })}
      {num('medicalOutOfPocket', '大病医疗目录内自付')}
      {num('charityDonation', '合规公益捐赠')}
      {num('spouseTaxableBase', '配偶税前年收入')}
      <p>配偶填 0 表示不统筹。填写后按双方合计税负与现金流比较，配偶仅减基本费用与分配的扣除。</p>
      {check('considerPersonalPension', '评估个人养老金')}
      {check('considerTaxAdvHealth', '评估税优健康险')}
      {check('considerEnterpriseAnnuity', '评估企业年金')}
    </Group>
    <Group icon={<BriefcaseBusiness size={17}/>} title="当前实际税务处理（按已享扣除与实际计税重算真实基线）" initial={!!v.actualEnabled}>
      {check('actualEnabled', "启用真实当前假设基线 A'")}
      {v.actualEnabled && <>
        {check('actualUseKnownTax','使用已知家庭全年实际税额')}
        {v.actualUseKnownTax ? num('actualKnownTax','已知家庭全年实际税额（含配偶）') : <>
          {check('actualSeparateBonus','年终奖已单独计税')}
          <p>按实际申报年额填写。房贷与租金不可重复，其他已享扣除不重复填三险一金、养老金和年金。配偶除基本费用外的扣除请据实填入。</p>
          {num('actualChildren','本人已报子女教育及照护')}
          {num('actualElderly','本人已报赡养老人')}
          {num('actualHousing','本人已报房贷或租房')}
          {num('actualOther','本人其他已享扣除')}
          {num('spouseChildren','配偶已报子女教育及照护')}
          {num('spouseElderly','配偶已报赡养老人')}
          {num('spouseHousing','配偶已报房贷或租房')}
          {num('spouseOther','配偶其他已享扣除')}
        </>}
        <p>养老金按个人年上限扣除。年金填实际缴纳且已获准扣除的金额。已知税额模式下缴存只影响现金。</p>
        {num('actualPension','本人已缴个人养老金')}
        {num('actualAnnuity','本人已缴年金')}
        {num('spousePension','配偶已缴个人养老金')}
        {num('spouseAnnuity','配偶已缴年金')}
      </>}
    </Group>
    <Group key={String(expanded)} initial={expanded} icon={<Building2 size={17}/>} title="高收入经营与车房支出">
      {rate('businessCostRate', '常规成本票比例', 0, 0.6)}
      <p>此处不含下列维护费、车费及办公支出，避免重复扣除。</p>
      {num('annualSoleMaintenance', '个体户年维护费')}
      {num('annualCompanyMaintenance', '公司年维护费')}
      {num('annualBusinessCarExpense', '全年公务车支出')}
      {choice('carStrategy', '用车方式', {
        personal: '个人税后承担', privateCarForBusiness: '私车公用 · 规范租赁', companyCar: '公司购置公务车',
      })}
      {v.carStrategy === 'privateCarForBusiness' && <>
        {num('annualPrivateCarLease', '其中合同年租金', { max: v.annualBusinessCarExpense,
          value: v.annualPrivateCarLease ?? v.annualBusinessCarExpense })}
        <p>默认全额为租金。请剔除凭票列支的公务油费、路费，按月均匀收租测算个税。</p>
      </>}
      {v.carStrategy === 'companyCar' && <>
        <p>请填当年可扣折旧与运维合计，车辆折旧年限按 {s.companyCarDepreciationYears} 年参考，不重复填入购车总价。</p>
        <CarExpense rules={rules} update={update}/>
      </>}
      {num('annualBusinessOfficeExpense', '全年经营办公租金等')}
      {num('companyBuyHousePrice', '模拟购房总价')}
      {v.companyBuyHousePrice > 0 && <>
        {num('houseHoldingYears', '持有年数', { unit: '年', min: 1, step: 1 })}
        {rate('houseAppreciationRate', '持有期累计涨跌幅', -1, 100)}
        {rate('personalHouseDeedRate', '个人购房契税率', s.personalHouseMinDeedRate, s.personalHouseMaxDeedRate)}
        {check('houseStandardCit','不符合小微企业其他条件，按标准企税率测算')}
        <p>未选时假定行业、人数和资产均符合条件，各年另按所得额判断。</p>
        {check('houseProfitConfirmed','已核同期利润及可弥补亏损台账')}
        {v.houseProfitConfirmed && <>
          {num('houseAnnualProfit','持有各年折旧前主营应税利润')}
          {num('houseAnnualLossOffset','持有各年可抵减的以前年度亏损')}
          {num('houseExitProfit','处置年度主营应税利润')}
          {num('houseExitLossOffset','处置年可用剩余亏损')}
          <p>按持有各年等额、期满后另年处置估算。亏损填各期独立可用额，勿重复使用同一笔余额。新增亏损不自动变现。</p>
        </>}
        {check('houseCustomDepreciation','单独设置税务折旧')}
        {v.houseCustomDepreciation && num('houseTaxDepreciation','持有期可税前扣除的累计折旧',{max:v.companyBuyHousePrice})}
        {check('houseLimitDistribution','按已核可分配利润限制分红')}
        {v.houseLimitDistribution && num('houseDistributable','弥补亏损与提取公积金后可分配上限')}
        {check('houseCashLimit','按分红前可用现金限制分红')}
        {v.houseCashLimit && num('houseCash','分红前可用现金')}
        {check('houseReduction','曾按公司法第 225 条减资补亏')}
        {v.houseReduction && <>
          {num('houseCapital','减资后注册资本')}
          {num('houseReserves','本次提取后法定和任意公积金合计')}
        </>}
        <p>未设上限时仅作全额分配压力假设。可分配利润与现金需分别确认，登记减资补亏后须复核禁分条件。</p>
        {check('onlyResidence', '个人购房为家庭唯一生活用房')}
        <p>个人契税按当地适用情形选择，区间 {pct(s.personalHouseMinDeedRate)}–{pct(s.personalHouseMaxDeedRate)}。</p>
      </>}
    </Group>
  </aside>
}
