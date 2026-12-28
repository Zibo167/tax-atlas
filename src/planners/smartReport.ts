import type { CnRules } from '../data'
import type { smartDiagnostic, SmartDiagnosticInput } from '../engines/cnSmartDiagnosticEngine'
import { money, pct } from './format'

export type SmartReport = ReturnType<typeof smartDiagnostic>
export const reportTitle = '个人合法税收筹划评估报告'
export const tiers = { low: '基础减免层', middle: '中产优化层', high: '高收入架构层', ultra: '超高收入顶层规划' }
export const risks = { safe: '法定扣除', conditional: '有条件', redline: '合规红线' }
export const housingLabels = { none: '无住房扣除', rent: '租房', mortgage: '首套房贷', both: '租金与房贷择优' }
export const cashBasis = '以当年总税负最低为优，未计以后领取养老金的税。现金从税前收入扣除当期税费、三险一金、新增缴存与保费、维护费、常规业务成本、车与办公费用、住房、医疗及捐赠支出。折旧以年化成本计，购房压力测试另列。'
export const disclaimer = '仅供学习与方案测算，不构成纳税申报或专业税务意见。请按实际交易、适用年度和主管税务机关的规定复核。'
export const fmt = (n: number) => Number.isInteger(n) ? '¥' + n.toLocaleString('zh-CN') : money(n)
export const effect = (n: number) => (n < 0 ? '多缴 ' : '节省 ') + fmt(Math.abs(n))

export function reportVersion(rules: CnRules, draft: boolean) {
  return rules.jurisdiction + '-' + rules.version + (draft ? '（本地草稿）' : '')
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
  if (r.sole) links.push(['《增值税法》第二十三条', rules.smallScaleVat.vatLawUrl])
  if (r.house) links.push([housing.vat2026DocNumber, housing.vat2026Url])
  return links
}

export const planColumns = ['方案', '总税负', '综合税率', '新增缴存及保费', '维护费', '净可支配现金']
export function planRows(r: SmartReport) {
  return r.plans.map((plan, index) => plan
    ? [plan.id + ' · ' + plan.name, fmt(plan.tax), pct(plan.rate), fmt(plan.payments), fmt(plan.maintenance), fmt(plan.net)]
    : [index === 2 ? 'C · 个体户组合' : 'D · 公司薪红组合', '不适用', '—', '—', '—', '—'])
}

export function formatSmartReportMarkdown(input: SmartDiagnosticInput, report: SmartReport, rules: CnRules, draft = false) {
  const { best, baseline, saving, playbook, house, company, companyReason, soleReason } = report
  const lines = [
    '# TaxAtlas · 寰宇财税库 — ' + reportTitle, '',
    '规则版本 ' + reportVersion(rules, draft) + ' · ' + tiers[report.tier], '',
    '## 场景摘要', '', scenarioSummary(input), '',
    '**最低税负方案 ' + best.id + ' · ' + best.name + '**，较现状预计节税 ' + fmt(saving) + '，净可支配现金 ' + fmt(best.net) + '。', '',
    '## 四方案对比（人民币元 / 年）', '',
    '| ' + planColumns.join(' | ') + ' |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...planRows(report).map(row => '| ' + row.join(' | ') + ' |'), '',
  ]
  if (companyReason) lines.push((soleReason ? 'C / D ' : 'D ') + companyReason, '')
  if (best.net < baseline.net) lines.push('最低税负方案比现状少 ' + fmt(baseline.net - best.net) + ' 可支配现金。', '')
  if (best.maintenance > report.optimized.tax - best.tax) lines.push('与 B 相比，节税额不足以覆盖年维护费。', '')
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
