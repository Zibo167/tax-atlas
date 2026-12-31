import { safeCell } from '../safeData'
import { draftLabel } from '../engines/ruleResolver'
import { releaseLabel } from '../releaseInfo'
import { ruleVersion } from '../studioModel'
import { cashRules, incomeRules, sourceById } from '../policy'
import type { CnRules } from '../data'
import type { smartDiagnostic, SmartDiagnosticInput } from '../engines/cnSmartDiagnosticEngine'
import { money, pct } from './format'

export type SmartReport = ReturnType<typeof smartDiagnostic>
export const reportTitle = '个人合法税收筹划评估报告'
export const tiers = { low: '基础减免层', middle: '中产优化层', high: '高收入架构层', ultra: '超高收入顶层规划' }
export const risks = { safe: '法定扣除', conditional: '有条件', redline: '合规红线' }
export const housingLabels = { none: '无住房扣除', rent: '租房', mortgage: '首套房贷', both: '租金与房贷择优' }
export const cashBasis = '变化额按方案值减未优化假设参照 A 计算。未计以后领取养老金的税。现金从税前收入扣除当期税费、三险一金、新增缴存与保费、维护费、常规业务成本、车与办公费用、住房、医疗及捐赠支出。折旧以年化成本计，购房压力测试另列。'
export const disclaimer = '仅供学习与方案测算，不构成纳税申报或专业税务意见。请按实际交易、适用年度和主管税务机关的规定复核。'
export const fmt = (n: number) => Number.isInteger(n) ? '¥' + n.toLocaleString('zh-CN') : money(n)
export const effect = (n: number) => (n < 0 ? '多缴 ' : '节省 ') + fmt(Math.abs(n))

export function reportVersion(rules: CnRules, draft: boolean) {
  return releaseLabel + ' · 预设为示例 · ' + rules.jurisdiction + '-' + rules.version + (draft ? '（本地草稿）' : '') + ' · ' + ruleVersion('cn', rules, draft)
}

// Only describe the scenario. Never serialize raw form fields or session snapshots.
export function scenarioSummary(v: SmartDiagnosticInput) {
  const car = { personal: '个人用车', privateCarForBusiness: '私车公用', companyCar: '公司购车' }
  const sources = [
    v.annualSalary || v.annualBonus ? '工资薪金' : '',
    v.sideBusinessIncome ? (v.hasIndependentBusiness ? '独立经营' : '劳务报酬') : '',
  ].filter(Boolean)
  return [
    v.spouseTaxableBase ? '家庭合并测算' : '个人测算',
    sources.join('与') || '未填收入', housingLabels[v.housingMode],
    v.annualBusinessCarExpense ? car[v.carStrategy] : '',
    v.companyBuyHousePrice ? '模拟购房' : '',
  ].filter(Boolean).join(' · ')
}

export function reportSources(r: SmartReport, rules: CnRules) {
  const housing = rules.propertyAndInvestment.secondHandHousing
  const links = [
    ['《个人所得税法》', 'https://fgk.chinatax.gov.cn/zcfgk/c100009/c5193028/content.html'],
    ['《个人所得税专项附加扣除暂行办法》', 'https://fgk.chinatax.gov.cn/zcfgk/c102440/c5209858/content.html'],
    [rules.smartPlanning.companyPurchaseRedlineDoc, 'https://fgk.chinatax.gov.cn/zcfgk/c102416/c5203326/content.html'],
  ]
  for (const rule of [...incomeRules.filter(item => ['pension','exp-cn-bonus'].includes(item.id)), ...cashRules]) {
    for (const source of rule.references) links.push([source.docNumber + ' ' + source.clause, source.url])
  }
  if (r.playbook.some(item => item.id === 'hainan') || r.notices.some(line => line.includes('海南'))) {
    const hainan = sourceById('cn-hainan-2025-guidance')
    links.push([hainan.docNumber, hainan.url])
  }
  if (r.sole) {
    const v = rules.smallScaleVat
    if (r.vatPeriods[0].policy.taxableWhen === '>=') {
      links.push(['《增值税法》第二十三、三十八条', v.vatLawUrl],
        ['财政部 税务总局公告2026年第10号第一条、第三条第（三）项第6点、第六条', v.transitionUrl])
    } else {
      links.push(['财政部 税务总局公告2023年第1号', v.historical.initialUrl],
        ['财政部 税务总局公告2023年第19号', v.historical.extensionUrl],
        ['国家税务总局公告2023年第1号第一条', v.historical.quarterlyUrl])
    }
    links.push(['城建税法第四条', v.cityTaxUrl], ['财税〔2016〕12号第一条', v.educationUrl],
      ['财政部 税务总局公告2023年第12号第二、四条', v.reliefUrl])
  }
  if (r.house) links.push([housing.vat2026DocNumber, housing.vat2026Url],
    ['公司法第 210、225 条','https://www.samr.gov.cn/xyjgs/flfg/art/2024/art_d4e84936a8a744f8928ac7aec7594345.html'],
    ['企业所得税法第 5、16、18 条','https://fgk.chinatax.gov.cn/zcfgk/c100009/c5193018/content.html'],
    ['旧房转让的扣除项目','https://www.chinatax.gov.cn/chinatax/n810341/n810765/n812183/n812866/c1197928/content.html'])
  return links
}

export function businessVatSummary(r: SmartReport, rules: CnRules) {
  if (!r.sole) return ''
  const { policy } = r.vatPeriods[0]
  const vat = rules.smallScaleVat
  const limit = policy.taxableWhen === '>=' ? '达到' : '超过'
  const quarters = r.vatPeriods.map(p => fmt(p.vat)).join('、')
  const city = pct(Math.min(vat.cityMaintenanceRate, vat.surtaxCombinedRate))
  const relief = policy.halfRelief ? '，六税两费减征 ' + pct(vat.sixTaxesTwoFeesReliefFactor) : ''
  return rules.taxYear + ' 年按季均分不含税销售额估算。限小规模普通应税交易、仅开普票、符合减征且无其他增值税优惠。'
    + '销售或出租不动产、转让土地使用权另核。每季' + limit + ' ' + fmt(policy.threshold) + ' 全额按 ' + pct(policy.rate) + ' 计税，否则免征。'
    + '四季代收额依次为 ' + quarters + '。全年代收增值税 ' + fmt(r.vat) + '，附加税费 ' + fmt(r.surtax)
    + '（综合 ' + pct(vat.surtaxCombinedRate) + '，季不超过 30 万元免两项教育附加，仅计城建税 ' + city + relief + '）。'
    + '价外代收增值税单列，不计入自身税负，也不减少净可支配现金。附加计入自身税负。'
}

export const planColumns = ['方案', '总税负', '综合税率', '新增缴存及保费', '维护费', '净可支配现金']
export function planRows(r: SmartReport) {
  return r.order.map(index => {
    const plan = r.plans[index]
    return plan
    ? [plan.id + ' · ' + plan.name, fmt(plan.tax), pct(plan.rate), fmt(plan.payments), fmt(plan.maintenance), fmt(plan.net)]
    : [index === 2 ? 'C · 个体户组合' : 'D · 公司薪红组合', '不适用', '—', '—', '—', '—']
  })
}

export function comparisonSummary(r: SmartReport, rules: CnRules) {
  const { flow: f, baseline, best } = r
  const direction = (change: number) => change === 0 ? '不变' :
    (change < 0 ? '减少 ' : '增加 ') + Math.abs(change).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 元'
  return {
    label: (rules.simulationMode === 'assume_extension' ? draftLabel + ' · ' : '') + rules.taxYear + ' 年 · ' + (r.priority === 'net' ? '可支配现金优先' : '当期税负优先') +
      ' · 方案 ' + best.id + ' 相对未优化假设参照 A',
    metrics: [
      { title: '当年税负' + direction(f.taxChange), values: fmt(baseline.tax) + ' → ' + fmt(best.tax) },
      { title: '可支配现金' + direction(f.netChange), values: fmt(baseline.net) + ' → ' + fmt(best.net) },
    ],
    references: [
      '未优化假设参照 A（假设年终奖并入且未填报专项附加扣除）。与 A 的差额不代表相对已申报税额的新增节税。',
      ...(r.actual ? [
        "真实当前假设基线 A' · " + r.actual.basis + '，家庭税负 ' + fmt(r.actual.tax) + '，可支配现金 ' + fmt(r.actual.net) + '，已缴养老金和年金 ' + fmt(r.actual.payments) + '。',
        "方案 B 相对 A' 的真实新增减税额 " + fmt(r.actual.savingVsB) + '（负值为增税），B 税负 ' + fmt(r.optimized.tax) + '，可支配现金' + direction(r.actual.cashChangeVsB) + '。仅据所填事实估算，不改变四方案排序。',
      ] : []),
    ],
    details: [
      '新增缴存 · 个人养老金 ' + fmt(f.pension) + '，年金 ' + fmt(f.annuity) + '，公积金 ' + fmt(f.fund),
      '商业健康险保费 ' + fmt(f.health) + ' · 维护费 ' + fmt(f.maintenance) + ' · 共同业务及车办支出 ' + fmt(f.businessExpenses),
      '递延纳税 · 个人养老金当期少缴 ' + fmt(f.pensionSaving) + '，按本期缴费本金估算领取税 ' + fmt(f.withdrawalTax) + '。年金领取税另核。',
      '日后可领取资金 · 新增养老金、年金及公积金本金合计 ' + fmt(Math.round((f.pension + f.annuity + f.fund) * 100) / 100)
        + '，未计收益，领取须满足条件。保费不计入本金，未来领取和税费不计入当年现金。',
    ],
  }
}

export function houseSummary(h: NonNullable<SmartReport['house']>) {
  const { purchase:b, holding:c, sale:s, distribution:d }=h.stages
  return [
    '分阶段压力测试（非完整企业所得税汇缴/土地增值税清算税额）。固定本期政策，不推定未来延续。',
    '买入 · 购价 '+fmt(b.price)+'，契税 '+fmt(b.deedTax)+'，初始账税成本均按 '+fmt(b.initialBasis)+' 估算。',
    '年度持有 · 年房产税 '+fmt(c.annualPropertyTax)+'，累计账面折旧 '+fmt(c.depreciation)+'，税务折旧 '+fmt(c.taxDepreciation)+'。'+
      (c.realizedShield===null ? '利润与亏损台账未核，税盾不计入现金。按固定税率足额利用的敏感性参考 '+fmt(c.potentialShield) :
        '每年弥补亏损后利润 '+fmt(c.profit)+'，累计可实现折旧税盾 '+fmt(c.realizedShield))+'。按等额扣除，不自动变现新增亏损。',
    ...(c.realizedShield===null ? ['仅作敏感性对照，若可全额利用税盾，公司购房税费 '+fmt(h.company.total)+'。该假设未计入上表。'] : []),
    '处置 · 账面价值 '+fmt(s.bookValue)+'，计税基础 '+fmt(s.taxBasis)+'，正处置所得 '+fmt(s.taxableGain)+'。'+
      (c.realizedShield===null?'主营及可用亏损均暂按零，合并跨档待核。':'处置年主营扣除可用亏损后 '+fmt(s.operating)+'。')+
      '合并应税所得 '+fmt(s.combined)+'，'+(s.cliff?'跨越小微门槛，整笔重算':'按合并档计算')+'，增量企税 '+fmt(s.cit)+'。处置损失不预计退税。',
    '土增税按购价近似扣除，需核评估价格、购房发票、契税凭证及地方认可的加计条件。契税率、房产原值减除比例与附加依属地核实。',
    '利润分配 · '+(d.limited?'按所填可分配上限':'假设税后账面收益可全额分配')+
      (d.cashLimited?'，受分红前可用现金约束':'，假设现金充足')+
      ({unknown:'，第 225 条条件待核，暂停分配',blocked:'，第 225 条禁分',released:'，两项公积金已达注册资本半数',none:'，假设未减资补亏'})[d.restriction]+'，分红 '+fmt(d.distribution)+'，个税 '+fmt(d.dividendTax)+'，公司留存 '+fmt(d.retained)+'。另核弥补亏损、法定公积金与股东会决议。留存未作为个人现金。',
  ]
}

export function formatSmartReportMarkdown(input: SmartDiagnosticInput, report: SmartReport, rules: CnRules, draft = false) {
  const { best, baseline, saving, playbook, house, company, companyReason, soleReason } = report
  const summary = comparisonSummary(report, rules)
  const lines = [
    '# TaxAtlas · 寰宇财税库 — ' + reportTitle, '',
    '规则版本 ' + reportVersion(rules, draft) + ' · ' + tiers[report.tier], '',
    ...report.notices,
    '## 场景摘要', '', scenarioSummary(input), '',
    '## ' + summary.label, '',
    ...summary.references, '',
    ...summary.metrics.map(m => '**' + m.title + '**　' + m.values), '',
    ...summary.details.map(line => '- ' + line), '',
    best.name + ' · 较未优化参照 A ' + (saving >= 0 ? '预计节税 ' : '税负增加 ') + fmt(Math.abs(saving)) + '，净可支配现金 ' + fmt(best.net) + '。', '',
    '## 四方案对比（人民币元 / 年）', '',
    '| ' + planColumns.join(' | ') + ' |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...planRows(report).map(row => '| ' + row.map(safeCell).join(' | ') + ' |'), '',
  ]
  if (report.sole) lines.push(businessVatSummary(report, rules), '')
  if (companyReason) lines.push((soleReason ? 'C / D ' : 'D ') + companyReason, '')
  if (best.net < baseline.net) lines.push('最低税负方案比未优化参照 A 少 ' + fmt(baseline.net - best.net) + ' 可支配现金。', '')
  if (best.maintenance && best.maintenance > report.optimized.tax - best.tax) lines.push('与 B 相比，节税额不足以覆盖年维护费。', '')
  lines.push(cashBasis, '', '## 可执行筹划清单', '', '各项节税额按不同基准测算，不可相加。', '')
  for (const item of playbook) {
    if (item.risk === 'redline') continue
    const amount = item.saving ? ' · ' + effect(item.saving) : ''
    lines.push('- **' + item.title + '**（' + risks[item.risk] + amount + '）' + item.condition + '（' + item.citation + '）　' + item.dimensions)
  }
  if (company || house) lines.push('', '## 车房账本', '')
  if (company) lines.push('公务车' + effect(company.carSaving) + '，办公支出' + effect(company.officeSaving) + '，车租个税 ' + fmt(company.leaseTax) + '。')
  if (house) lines.push('', house.years + ' 年持有与退出压力测试中，个人购房税费 ' + fmt(house.personal.total)
    + '，公司购房税费 ' + fmt(house.stressTotal) + '。全周期税费不并入年度税负。压力测试固定测算年度参数，不推定优惠在持有期或出售时已延续。')
  if (house) lines.push(...houseSummary(house).map(line=>'- '+line))
  lines.push('', '## 合规红线', '')
  for (const item of playbook) {
    if (item.risk === 'redline') lines.push('- **' + item.title + '**　' + item.condition + '（' + item.citation + '）　' + item.dimensions)
  }
  lines.push('', '## 官方依据', '',
    ...reportSources(report, rules).map(([name, url]) => '- [' + name + '](' + url + ')'),
    '', '> **免责声明**　' + disclaimer, '')
  return lines.join('\n')
}
