import { ruleVersion } from '../studioModel'
import { cashRules, incomeRules } from '../policy'
import type { CnRules } from '../data'
import type { smartDiagnostic, SmartDiagnosticInput } from '../engines/cnSmartDiagnosticEngine'
import { money, pct } from './format'

export type SmartReport = ReturnType<typeof smartDiagnostic>
export const reportTitle = '个人合法税收筹划评估报告'
export const tiers = { low: '基础减免层', middle: '中产优化层', high: '高收入架构层', ultra: '超高收入顶层规划' }
export const risks = { safe: '法定扣除', conditional: '有条件', redline: '合规红线' }
export const housingLabels = { none: '无住房扣除', rent: '租房', mortgage: '首套房贷', both: '租金与房贷择优' }
export const cashBasis = '变化额按方案值减现状基线 A 计算。未计以后领取养老金的税。现金从税前收入扣除当期税费、三险一金、新增缴存与保费、维护费、常规业务成本、车与办公费用、住房、医疗及捐赠支出。折旧以年化成本计，购房压力测试另列。'
export const disclaimer = '仅供学习与方案测算，不构成纳税申报或专业税务意见。请按实际交易、适用年度和主管税务机关的规定复核。'
export const fmt = (n: number) => Number.isInteger(n) ? '¥' + n.toLocaleString('zh-CN') : money(n)
export const effect = (n: number) => (n < 0 ? '多缴 ' : '节省 ') + fmt(Math.abs(n))

export function reportVersion(rules: CnRules, draft: boolean) {
  return rules.jurisdiction + '-' + rules.version + (draft ? '（本地草稿）' : '') + ' · ' + ruleVersion('cn', rules, draft)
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
  if (r.house) links.push([housing.vat2026DocNumber, housing.vat2026Url])
  return links
}

export function businessVatSummary(r: SmartReport, rules: CnRules) {
  if (!r.sole) return ''
  const { policy } = r.vatPeriods[0]
  const vat = rules.smallScaleVat
  const limit = policy.taxableWhen === '>=' ? '达到' : '超过'
  const quarters = r.vatPeriods.map(p => fmt(p.vat)).join('、')
  const city = pct(Math.min(vat.cityMaintenanceRate, vat.surtaxCombinedRate))
  const relief = vat.sixTaxesTwoFeesHalfRelief ? '，六税两费减征 ' + pct(vat.sixTaxesTwoFeesReliefFactor) : ''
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
    label: rules.taxYear + ' 年 · ' + (r.priority === 'net' ? '可支配现金优先' : '当期税负优先') +
      ' · 方案 ' + best.id + ' 相对现状 A',
    metrics: [
      { title: '当年税负' + direction(f.taxChange), values: fmt(baseline.tax) + ' → ' + fmt(best.tax) },
      { title: '可支配现金' + direction(f.netChange), values: fmt(baseline.net) + ' → ' + fmt(best.net) },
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

export function formatSmartReportMarkdown(input: SmartDiagnosticInput, report: SmartReport, rules: CnRules, draft = false) {
  const { best, baseline, saving, playbook, house, company, companyReason, soleReason } = report
  const summary = comparisonSummary(report, rules)
  const lines = [
    '# TaxAtlas · 寰宇财税库 — ' + reportTitle, '',
    '规则版本 ' + reportVersion(rules, draft) + ' · ' + tiers[report.tier], '',
    '## 场景摘要', '', scenarioSummary(input), '',
    '## ' + summary.label, '',
    ...summary.metrics.map(m => '**' + m.title + '**　' + m.values), '',
    ...summary.details.map(line => '- ' + line), '',
    best.name + ' · ' + (saving >= 0 ? '预计节税 ' : '税负增加 ') + fmt(Math.abs(saving)) + '，净可支配现金 ' + fmt(best.net) + '。', '',
    '## 四方案对比（人民币元 / 年）', '',
    '| ' + planColumns.join(' | ') + ' |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...planRows(report).map(row => '| ' + row.join(' | ') + ' |'), '',
  ]
  if (report.sole) lines.push(businessVatSummary(report, rules), '')
  if (companyReason) lines.push((soleReason ? 'C / D ' : 'D ') + companyReason, '')
  if (best.net < baseline.net) lines.push('最低税负方案比现状少 ' + fmt(baseline.net - best.net) + ' 可支配现金。', '')
  if (best.maintenance && best.maintenance > report.optimized.tax - best.tax) lines.push('与 B 相比，节税额不足以覆盖年维护费。', '')
  lines.push(cashBasis, '', '## 可执行筹划清单', '', '各项节税额按不同基准测算，不可相加。', '')
  for (const item of playbook) {
    if (item.risk === 'redline') continue
    const amount = item.saving ? ' · ' + effect(item.saving) : ''
    lines.push('- **' + item.title + '**（' + risks[item.risk] + amount + '）' + item.condition + '（' + item.citation + '）')
  }
  if (company || house) lines.push('', '## 车房账本', '')
  if (company) lines.push('公务车' + effect(company.carSaving) + '，办公支出' + effect(company.officeSaving) + '，车租个税 ' + fmt(company.leaseTax) + '。')
  if (house) lines.push('', house.years + ' 年持有与退出压力测试中，个人购房税费 ' + fmt(house.personal.total)
    + '，公司购房税费 ' + fmt(house.company.total) + '。全周期税费不并入年度税负。')
  lines.push('', '## 合规红线', '')
  for (const item of playbook) {
    if (item.risk === 'redline') lines.push('- **' + item.title + '**　' + item.condition + '（' + item.citation + '）')
  }
  lines.push('', '## 官方依据', '',
    ...reportSources(report, rules).map(([name, url]) => '- [' + name + '](' + url + ')'),
    '', '> **免责声明**　' + disclaimer, '')
  return lines.join('\n')
}
