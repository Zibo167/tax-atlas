import EvidenceOverview from './EvidenceOverview'
import RuleControls from './RuleControls'
import { radarPolicies } from './engines/ruleResolver'
import { annualSources, ruleBase } from './studioModel'
import { currentRelease, releaseLabel, releases } from './releaseInfo'
import { PolicyList } from './PolicyList'
import { linkLabels, validity } from './policy'
import { matchSources } from './libraryIndex'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, ChevronRight, Download, RotateCcw, Search, Undo2 } from 'lucide-react'
import { comparisons, daysLeft, sources, useData } from './data'
import { plannerCount, plannerNames } from './catalog'
import { tableEntries } from './libraryIndex'
import { ruleVersion, baseline, downloadFile, isFraction, parameters, type Region, type Scalar } from './studioModel'
import { KnowledgeEditor } from './StudioKnowledge'
import { VatReferences } from './VatReferences'
import './studio.css'

const groups: Record<string, string> = {
  annualBonusSeparate: '全年一次性奖金',
  comprehensiveIncome: '综合所得',
  specialAdditionalDeductions: '专项附加扣除',
  personalPension: '个人养老金',
  laborRemunerationPrepayment: '劳务、稿酬与特许权',
  individualBusiness: '个体工商户',
  smallScaleVat: '小规模增值税',
  smallLowProfitEnterprise: '小型微利企业',
  propertyAndInvestment: '财产与投资',
  smartPlanning: '智能综合评估',
  'federal.standardDeduction': '联邦标准扣除',
  'federal.ordinaryBrackets': '联邦普通所得',
  'federal.ltcgBrackets': '长期资本利得 LTCG',
  'federal.niit': '净投资收益税 NIIT',
  'federal.amt': '替代性最低税 AMT',
  'federal.equityComp': '股权激励 RSU / ESPP',
  'federal.lossHarvesting': '亏损收割',
  'federal.contributionLimits': '账户缴款上限',
  ...Object.fromEntries(Object.entries(baseline.us.states).map(([k, v]) => ['states.' + k, v.nameZh])),
  nraInvestment: '非居民投资 NRA',
  expiringPolicies: '政策到期日',
}

const names: Record<string, string> = {
  enabled: '年终奖单独计税', basicDeductionAnnual: '年度基本减除费用',
  brackets: '税级', monthlyBrackets: '折算月度', rate: '税率', max: '上限',
  annualCap: '年度缴存上限', withdrawalTaxRate: '领取税率',
  infantCareMonthly: '婴幼儿照护每月', childEducationMonthly: '子女教育每月',
  elderlyOnlyChildMonthly: '赡养老人每月（独生子女）', elderlySharedMaxMonthly: '赡养老人每月分摊上限',
  housingLoanMonthly: '房贷利息每月', housingRentMonthlyTiers: '住房租金每月',
  continuingEducationDegreeMonthly: '学历教育每月', continuingEducationCertAnnual: '职业资格年度扣除',
  seriousIllnessDeductible: '大病医疗起扣额', seriousIllnessCap: '大病医疗扣除上限',
  flatDeductionThreshold: '定额扣除适用上限', flatDeductionAmount: '定额减除费用',
  percentDeductionRate: '费用扣除比例', manuscriptDiscountFactor: '稿酬减计系数',
  manuscriptPrepayRate: '稿酬预扣率', royaltyPrepayRate: '特许权使用费预扣率',
  halfReductionCap: '减半征收应税所得上限', halfReductionFactor: '减征比例',
  ownerBasicDeductionAnnual: '业主年度费用扣除', quarterlyExemptionSales: '季度起征点（不含税）',
  monthlyExemptionSales: '月度起征点（不含税）', cityMaintenanceRate: '免两项教育附加时的城建税率',
  reducedRate: '优惠征收率', standardCollectionRate: '标准征收率',
  surtaxCombinedRate: '附加税费综合税率', sixTaxesTwoFeesHalfRelief: '六税两费减半',
  sixTaxesTwoFeesReliefFactor: '六税两费减征比例', annualSmallScaleLimit: '小规模年销售额上限',
  taxableIncomeCap: '年应纳税所得额上限', effectiveCitRate: '优惠企业所得税率',
  standardCitRate: '标准企业所得税率', dividendIitRate: '分红个税税率',
  lowIncomeMax: '基础减免层收入上限', middleIncomeMax: '中产优化层收入上限',
  highIncomeMax: '高收入架构层收入上限', housingFundBaseMonthlyMax: '公积金月缴存基数参考上限',
  housingFundMinRate: '公积金缴存比例下限', personalHouseMinDeedRate: '个人购房契税下限',
  personalHouseMaxDeedRate: '个人购房契税上限', landValueTaxBrackets: '土地增值税',
  taxAdvHealthInsuranceAnnualCap: '税优健康险年度扣除上限',
  enterpriseAnnuityIndividualRateCap: '企业年金个人缴费扣除比例上限',
  housingFundMaxRate: '公积金缴存比例上限', charityDeductionIncomeRatio: '公益捐赠扣除比例上限',
  hainanCapRate: '海南自贸港个税税负上限', hainanMinIncome: '海南自贸港收入门槛',
  companyCarDepreciationYears: '公务车折旧年限', companyCarImmediateCap: '公务车一次性扣除限额',
  companyCarVatRate: '公务车增值税税率', privateCarLeaseTaxRate: '私车公用租金个税税率',
  companyHouseDeedRate: '公司购房契税税率', companyHousePropertyTaxDiscount: '房产原值减除比例',
  companyHousePropertyTaxRate: '公司持有房产税税率', companyHouseDepreciationYears: '公司房产折旧年限',
  companyHouseSellVatSurtaxRate: '公司售房增值税及附加综合税率',
  equityIncentiveSeparateEnabled: '股权激励单独计税', aShareDividendRates: 'A 股股息',
  shortHoldingMonths: '短期持股月数', mediumHoldingMonths: '中期持股月数',
  underOneMonth: '短期税率', oneMonthToOneYear: '中期税率', overOneYear: '长期税率',
  housingRental: '住房出租', monthlyVatThreshold: '月租金免征额', reducedVatRate: '增值税优惠征收率',
  residentialIitRate: '个税税率', residentialPropertyTaxRate: '房产税率', monthlyRepairCap: '月修缮费上限',
  standardExpenseThreshold: '费用扣除分界', standardFlatDeduction: '定额扣除',
  standardPercentDeduction: '比例扣除', typicalComprehensiveRate: '核定综合税率参考',
  secondHandHousing: '二手房', vatExemptHoldingYears: '免增值税持有年数', vatLevyRate: '2026 年增值税征收率',
  vatLegacyLevyRate: '2025 年增值税征收率（对照）', iitNetGainRate: '差额个税税率',
  typicalAssessedRate: '核定税率参考', upperAssessedRate: '核定税率上沿',
  onlyResidenceExemptYears: '免个税持有年数', fiveYearOnlyResidenceExempt: '唯一住房免个税',
  foreignIncomeIitRate: '境外收入个税税率', single: '单身', mfj: '夫妻合报', hoh: '户主', mfs: '夫妻分别申报',
  k401Employee: '401(k) 雇员递延上限', k401CatchUp50: '401(k) 年满 50 岁追加', k401SuperCatchUp60To63: '401(k) 60 至 63 岁追加',
  k401TotalDc: '固定缴款计划合计上限', k401RothCatchUpWages: '强制 Roth 追加工资门槛（上年）',
  ira: 'IRA 共享限额', iraCatchUp50: 'IRA 年满 50 岁追加', hsaSelf: 'HSA 个人', hsaFamily: 'HSA 家庭', hsaCatchUp55: 'HSA 年满 55 岁追加',
  rothSingleStart: 'Roth 单身或户主 MAGI 递减起点', rothSingleEnd: 'Roth 单身或户主禁入门槛',
  rothJointStart: 'Roth 联合申报 MAGI 递减起点', rothJointEnd: 'Roth 联合申报禁入门槛',
  iraCoveredSingleStart: '有雇主计划 · 单身 IRA 抵扣递减起点', iraCoveredSingleEnd: '有雇主计划 · 单身 IRA 抵扣递减终点',
  iraCoveredJointStart: '有雇主计划 · 合报 IRA 抵扣递减起点', iraCoveredJointEnd: '有雇主计划 · 合报 IRA 抵扣递减终点',
  iraMfsCohabitingEnd: '同住分报 IRA 递减终点', rate28ThresholdMfs: '分报 AMT 28% 起点',
  thresholds: '起征点', ordinaryIncomeOffsetCap: '抵减普通所得上限',
  exemption: 'AMT 免税额', phaseoutThreshold: '免税额递减起点', phaseoutRate: '免税额递减率',
  rate26: 'AMT 第一档税率', rate28: 'AMT 第二档税率', rate28Threshold: 'AMT 第二档起点',
  rsuSupplementalRate: 'RSU 补充工资预扣率', rsuSupplementalHighRate: 'RSU 超额部分预扣率',
  rsuSupplementalHighThreshold: 'RSU 高档预扣起点', additionalMedicareRate: '额外医保税率',
  additionalMedicareThreshold: '额外医保税起征点', esppMaxDiscountRate: 'ESPP 最高折扣率',
  ordinaryIncomeOffsetCapMfs: '夫妻分报抵减上限', washSaleWindowDays: '洗售窗口单侧天数',
  standardDeduction: '标准扣除', hsaStateTaxConformity: 'HSA 跟随联邦免税',
  surchargeThreshold: '附加税起征点', surchargeRate: '附加税率',
  highIncomeRecaptureAgi: '高收入回补 AGI 门槛', recapturePhaseInBand: '高收入回补过渡区间（美元）',
  localBrackets: '地方税',
  ltcgStandardDeduction: 'LTCG 标准扣除', ltcgSurtaxThreshold: 'LTCG 附加税起征点',
  ltcgBaseRate: 'LTCG 基本税率', ltcgSurtaxRate: 'LTCG 附加税率',
  statutoryDividendWht: '法定股息预提税率', cnUsTreatyDividendWht: '中美协定股息预提税率',
  irelandUcitsInternalWht: '爱尔兰 UCITS 内部预提率', irelandInvestorExitWht: '爱尔兰投资者退出预提率',
  nraCapitalGainsUsTax: '非居民资本利得税率', nraEstateTaxExemption: '美国遗产税免税额',
  nraEstateTaxBrackets: '遗产税',
}

function label(path: string, region: Region, year: number) {
  if (path.startsWith('expiringPolicies.')) return ruleBase(region, year).expiringPolicies[Number(path.split('.')[1])].title
  const group = Object.keys(groups).find(g => path.startsWith(g + '.'))!
  return path.slice(group.length + 1).split('.').map(k =>
    /^\d+$/.test(k) ? '第 ' + (Number(k) + 1) + ' 档' : names[k] ?? k,
  ).join(' · ')
}

function Parameter({ region, path, value, original }: {
  region: Region; path: string; value: Scalar; original: Scalar
}) {
  const { editRule, usYear } = useData()
  const [invalid, setInvalid] = useState<{ text: string; error: string } | null>(null)
  function update(input: string | boolean) {
    try {
      if (input === '') throw new Error('请填入参数')
      editRule(region, path, typeof value === 'number' ? Number(input) : input)
      setInvalid(null)
    } catch (err) {
      setInvalid({ text: String(input), error: (err as Error).message })
    }
  }
  const title = label(path, region, usYear)
  const percent = isFraction(path) || path.startsWith('smartPlanning.landValueTaxBrackets.')
  return <div className={'ps-param' + (original !== value ? ' ps-changed' : '')}>
    <label htmlFor={'ps-' + path}>{title}<code>{path}</code></label>
    <div className="ps-field">
      {typeof value === 'boolean'
        ? <button type="button" role="switch" id={'ps-' + path} aria-label={title} aria-checked={value}
          onClick={() => update(!value)}>{value ? '开启' : '关闭'}<span /></button>
        : <input id={'ps-' + path} type={typeof value === 'number' ? 'number' : 'date'}
          value={invalid?.text ?? value} min={typeof value === 'number' ? 0 : undefined} step="any"
          aria-invalid={!!invalid} onChange={e => update(e.target.value)} />}
      {original !== value && <button className="ps-undo" title={'恢复 ' + original}
        aria-label={'恢复 ' + title} onClick={() => update(typeof original === 'boolean' ? original : String(original))}><Undo2 size={15} /></button>}
      {invalid ? <small role="alert">{invalid.error}，未应用</small> :
        percent && <small>{Number((Number(value) * 100).toFixed(6))}%</small>}
    </div>
  </div>
}

function RulesPanel({ region }: { region: Region }) {
  const [params, setParams] = useSearchParams()
  const { cn, us, cnDraft, usDraft, resetRules } = useData()
  const rules = region === 'cn' ? cn : us
  const draft = region === 'cn' ? cnDraft : usDraft
  const defaults = parameters(ruleBase(region, rules.taxYear))
  const values = parameters(rules)
  const exported = draft ? { ...rules, draft: true, notice: ruleVersion(region, rules, true),
    ...(region === 'cn' && { coverage: radarPolicies(cn).map(p => p.resolution) }) } : rules
  const [search, setSearch] = useState('')
  const [resetKey, setResetKey] = useState(0)
  const available = Object.keys(groups).filter(g => Object.keys(values).some(path => path.startsWith(g + '.')))
  const requested = params.get('group') ?? ''
  const active = available.includes(requested) ? requested : available[0]
  const query = search.trim().toLowerCase()
  const matching = Object.keys(values).filter(path => {
    if (!query) return path.startsWith(active + '.')
    const group = available.find(g => path.startsWith(g + '.'))!
    return [path, groups[group], label(path, region, rules.taxYear)].join(' ').toLowerCase().includes(query)
  })
  return <section className="ps-box">
    <div className="ps-toolbar">
      <div className="ps-segment">
        {(['cn', 'us'] as const).map(r => <Link key={r} to={'?tab=rules&region=' + r}
          aria-current={r === region ? 'page' : undefined}>{(r === 'cn' ? cn : us).id.toUpperCase()}</Link>)}
      </div>
      <span className={draft ? 'ps-alert' : 'ps-good'}>{draft ? '本地草稿已生效 · 已自定义' : '本站整理版'} · v{rules.version}</span>
      <p className="small rule-changes">{ruleVersion(region,rules,draft)}</p>
      <div className="ps-actions">
        <button className="btn" disabled={!draft} onClick={() => { resetRules(region); setResetKey(k => k + 1) }}>
          <RotateCcw size={15} />恢复本站整理版</button>
        <button className="btn primary" onClick={() => downloadFile(rules.id + '.json', JSON.stringify({...exported, releaseLabel, draft}, null, 2))}>
          <Download size={15} />导出 JSON</button>
      </div>
    </div>
    <RuleControls region={region}/>
    <div className="ps-rulebody">
      <aside>
        <label className="ps-search"><Search size={16} /><input type="search" value={search} placeholder="查找参数"
          aria-label="查找参数" onChange={e => setSearch(e.target.value)} /></label>
        <div className="ps-groups">{available.map(key =>
          <button key={key} aria-pressed={!query && active === key} onClick={() => {
            setParams({tab:'rules', region, group:key}, {replace:true})
            setSearch('')
          }}>
            {groups[key]}<ChevronRight size={15} /></button>)}</div>
      </aside>
      <div className="ps-fields" key={rules.id + resetKey}>
        <h2>{query ? '匹配参数 · ' + matching.length : groups[active]}</h2>
        <p className="ps-muted">修改即时应用于本机计算器，税率用小数填写。调整档位时自动同步相邻起点和速算扣除数。</p>
        {!query && (active === 'federal.amt' || active === 'federal.equityComp') &&
          <Link className="cta mb-4" to={'/planners?tool=us-equity-comp' + (active === 'federal.amt' ? '&mode=iso' : '')}>
            {plannerNames['us-equity-comp']}<ChevronRight size={15} />
          </Link>}
        {!query && active === 'smartPlanning' && <p className="ps-muted">收入分层、公积金基数参考上限和个人购房契税区间为测算假设。海南优惠期限可在「政策到期日」调整。</p>}
        {matching.some(path => path.startsWith('smallScaleVat.')) && <p className="ps-muted">
          2026–2027 年月 10 万元、季 30 万元，未达免征，达到即全额计税。普通交易符合条件减按 1%，销售或出租不动产、转让土地使用权另核。
          2023–2025 年不超过门槛免征。月、季按所属期独立比较，没有全年免征额。两项教育附加另按月不超过 10 万、季不超过 30 万免征，城建税默认按市区估算。
          自定义起征点和优惠率用于本地试算，修改到期日不会延长法定适用期。<br/><VatReferences rules={baseline.cn} charges/>
        </p>}
        {matching.map(path => <Parameter key={path} path={path} region={region} value={values[path]} original={defaults[path]} />)}
        {!matching.length && <p>未找到参数，请尝试中文名称或 JSON 字段名。</p>}
      </div>
    </div>
  </section>
}

function Expiry() {
  const { cn, us } = useData()
  const policies = [
    ...radarPolicies(cn).map(p => ({ ...p, region: cn.jurisdiction, days: daysLeft(p.effectiveTo) })),
    ...us.expiringPolicies.map(p => ({ ...p, region: us.jurisdiction, days: daysLeft(p.effectiveTo),
      resolution: null, localTo: p.effectiveTo })),
  ].sort((a, b) => a.days - b.days)
  return <section className="ps-box ps-list">
    <div className="ps-toolbar"><h2>政策到期雷达</h2><p className="ps-muted">距到期日不足 90 天或需要年度复核时提醒</p></div>
    <h3 className="ps-pad">个人所得税 · 分项法定期限</h3>
    <PolicyList />
    <RuleControls region="cn"/><RuleControls region="us"/>
    <h3 className="ps-pad">测算参数提醒 · 自定义日期不改变法定期限</h3>
    {policies.map(p => <article key={p.id}>
      <div className={p.days < 0 ? 'ps-danger' : p.days < 90 || p.region === us.jurisdiction ? 'ps-alert' : 'ps-good'}>
        <strong>{p.days < 0 ? '已过期' : p.days === 0 ? '今日到期' : '剩 ' + p.days + ' 天'}</strong>
        <code>{p.effectiveTo}</code>
      </div>
      <div><h3>{p.title}</h3><p>{p.impact}</p>
        {p.resolution && <p>{cn.taxYear} 年 · {p.resolution.reason} 官方截止 {p.resolution.officialTo}
          {p.localTo !== p.resolution.officialTo && ' · 本地设定 ' + p.localTo}</p>}{p.id === 'exp-cn-smallvat'
        ? <a className="underline" href={cn.smallScaleVat.transitionUrl} target="_blank" rel="noreferrer">{p.docNumber}</a>
        : <code>{p.docNumber}</code>}</div>
      <span>{p.region} · {p.region === us.jurisdiction ? '年度复核' : '阶段优惠'}</span>
    </article>)}
  </section>
}

function Sources() {
  const [params,setParams] = useSearchParams()
  const source = params.get('source')
  const [term, setTerm] = useState('')
  const [kind, setKind] = useState('')
  const extra = annualSources.filter(s => (!source || source === s.id) && (!kind || kind === s.linkType)
    && [s.id,s.title,s.docNumber,s.authority,s.clause,s.auditNote].join(' ').toLowerCase().includes(term.trim().toLowerCase()))
  const matches = matchSources(term).filter(s => !source || s.id === source)
  const found = matches.filter(s => !kind || s.linkType === kind)
  return <section className="ps-box ps-list">
    <div className="ps-toolbar"><h2>官方来源 · {found.length}</h2>
      {source && <button className="btn" onClick={()=>{
        const next = new URLSearchParams(params)
        next.delete('source')
        setParams(next)
      }}>定位来源 · {source} ×</button>}
      <label className="ps-search"><Search size={16} /><input type="search" placeholder="机构、文号或标题"
        aria-label="筛选官方来源" value={term} onChange={e => setTerm(e.target.value)} /></label>
    </div>
    <div className="ps-pad source-filter" role="group" aria-label="来源分类">
      {Object.entries({ '': '全部', ...linkLabels }).map(([key, name]) => <button key={key}
        className="btn" aria-pressed={kind === key} onClick={() => setKind(key)}>
        {name} {matches.filter(s => !key || s.linkType === key).length}
      </button>)}
      <p>已复核所列范围 {found.filter(s => s.contentReviewedAt).length} 条。链接检查仅记录访问结果，专题与检索入口不代表条文已核。</p>
    </div>
    {found.map(s => <article key={s.id}>
      <div><strong>{s.jurisdiction} · {linkLabels[s.linkType]}</strong><code>{s.id}</code></div>
      <div><h3><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}<ArrowUpRight size={16} /></a></h3>
        <p>{s.authority}</p><code>{s.docNumber}</code>
        <p>{s.clause && s.clause + ' · '}{s.auditNote}</p>
        <p>成文 {s.issuedAt || '待核'} · 发布 {s.publicationUrl ? <a href={s.publicationUrl} target="_blank" rel="noreferrer">{s.publishedAt} ↗</a> : s.publishedAt || '待核'} · 适用 {validity(s)}</p></div>
      <span>链接 {s.linkCheckedAt} · {s.linkStatus === 'opened' ? '已打开' : '未确认'}<br/>
        内容复核 {s.contentReviewedAt || '待复核'}</span>
    </article>)}
    {extra.length > 0 && <section className="ps-pad">
      <h3>年度补充依据 · {extra.length}</h3>
      {extra.map(s => <div key={s.id} className="rule-controls">
        <a className="underline" target="_blank" rel="noreferrer" href={s.url}>{s.docNumber} · {s.title}</a>
        <span>{s.id} · {s.clause} · {validity(s)} · {s.auditNote}</span>
        <small>链接 {s.linkCheckedAt} · 内容复核 {s.contentReviewedAt || '待复核'}</small>
      </div>)}
    </section>}
    {!found.length && !extra.length && <p className="ps-pad">未找到匹配的来源</p>}
  </section>
}

const tabs = { rules: '规则参数', expiry: '到期雷达', knowledge: '词条编辑', sources: '官方来源', changelog: '更新日志' }

export default function Studio() {
  const [params] = useSearchParams()
  const { entries, storageError } = useData()
  const requested = params.get('tab') ?? ''
  const tab = Object.hasOwn(tabs, requested) ? requested : 'rules'
  const region = params.get('region') === 'us' ? 'us' : 'cn'
  return <div className="ps">
    <div className="ps-navigation">
      <nav aria-label="维护中心" className="ps-tabs">
        {Object.entries(tabs).map(([id, name]) => <Link key={id} to={'?tab=' + id}
          aria-current={tab === id ? 'page' : undefined}>{name}</Link>)}
      </nav>
      <p className="ps-muted">
        <Link to="/library">{entries.length} 篇词条</Link>
        {' · '}<Link to="/library?mode=tables">{tableEntries(entries).length} 张速查表</Link>
        {' · '}<Link to="?tab=sources">{sources.length} 条官方来源</Link>
        {' · '}<Link to="?tab=sources">{annualSources.length} 条年度补充依据</Link>
        {' · '}<Link to="/planners">{plannerCount} 个计算器</Link>
      </p>
    </div>
    <p className="ps-muted">{releaseLabel} · 计算器预设为示例数据</p>
    <EvidenceOverview/>
    {storageError && <p role="alert">{storageError}</p>}
    {tab === 'rules' && <RulesPanel key={region} region={region} />}
    {tab === 'expiry' && <Expiry />}
    {tab === 'knowledge' && <KnowledgeEditor />}
    {tab === 'sources' && <Sources key={params.get('source')} />}
    {tab === 'changelog' && <article className="ps-box ps-pad">
      <h2>{currentRelease.version}</h2><code>当前发布 · {currentRelease.jurisdictions.join(' / ')}</code>
      <ul>{currentRelease.highlights.map(item=><li key={item}>{item}</li>)}</ul>
    </article>}
    {tab === 'changelog' && [...releases,...comparisons.changelog].map(change => <article key={change.version} className="ps-box ps-log ps-pad">
      <h2>{change.version}</h2><code>{change.jurisdictions.join(' / ')}</code>
      <ul>{change.highlights.map(item => <li key={item}>{item}</li>)}</ul>
    </article>)}
  </div>
}
