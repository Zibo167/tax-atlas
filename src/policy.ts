import { baseline, sources, annualSources } from './studioModel'

export const linkLabels: Record<string, string> = {
  direct: '原文直链', topic: '专题入口', search: '检索入口', pending: '待复核',
}
export type Source = typeof sources[number] | typeof annualSources[number]

export function validity(s: Pick<Source, 'effectiveFrom' | 'effectiveTo' | 'endStatus'> & { startStatus?: string }) {
  return (s.effectiveFrom || (s.startStatus==='not_specified' ? '原文未列起日' : '起日待核')) + ' 至 ' +
    (s.effectiveTo || (s.endStatus === 'not_specified' ? '原文未列截止日' : '截止日待核'))
}
export function sourceById(id: string) {
  const source = sources.find(item => item.id === id) ?? annualSources.find(item => item.id === id)
  if (!source) throw new Error('缺少来源 ' + id)
  return source
}

// Dates and review records belong to the cited provision, never to a whole article.
function rule(id: string, title: string, sourceId: string, subject: string, period: string,
  condition: string, exclusions: string, replaces = '', related: string[] = []) {
  const source = sourceById(sourceId)
  return { ...source, id, title, subject, period, condition, exclusions, replaces,
    references: [source, ...related.map(sourceById)] }
}
export const incomeRules = [
  rule('exp-cn-bonus', '年终奖单独计税', 'cn-2023-30', '居民个人', '纳税年度',
    '符合规定的全年一次性奖金可选单独计税', '普通月奖不适用'),
  rule('exp-cn-equity', '上市公司股权激励单独计税', 'cn-2023-25', '居民个人', '纳税年度',
    '符合条件，同年多次合并计算', '不用于非上市公司递延'),
  rule('private-equity', '非上市公司股权激励递延', 'cn-2016-101', '符合规定的员工', '授予至转让',
    '累计人数 ≤ 最近6个月在职职工平均人数 × 30%', '须另核期限、备案和行业等条件', '', ['cn-sta-2016-62']),
  rule('pension', '个人养老金', 'cn-2024-21', '个人养老金参加人', '纳税年度',
    '全国缴费据实扣除 ≤ 12,000 元/年，领取单独按 3%', '限规定账户，先行城市按第六条衔接', 'cn-2022-34'),
  rule('severance', '辞退补偿金', 'cn-2018-164', '解除劳动关系的个人', '一次性',
    '当地上年职工平均工资三倍以内免税，超额单独计税', '提前退休、内部退养另核'),
]

const vat = baseline.cn.smallScaleVat
const vatRule = (historical: boolean) => {
  const period = historical ? vat.historical : vat
  return {
    ...rule(historical ? 'vat-history' : 'exp-cn-smallvat', historical ? '历史免征' : '起征点与减征',
      historical ? 'cn-2023-19' : 'cn-2026-10', '小规模纳税人', '月或季',
      '不含税销售额 ' + period.taxableWhen + ' 月10万元或季30万元，全额计税，符合条件减按1%',
      '销售或出租不动产、转让土地使用权另核', historical ? '' : 'vat-history',
      historical ? ['cn-2023-1', 'cn-sta-2023-1'] : ['cn-npc-vat-law-2026', 'cn-vat-826', 'cn-sta-2026-4']),
    effectiveFrom: period.effectiveFrom, effectiveTo: period.effectiveTo,
    operator: period.taxableWhen, unit: 'CNY', monthly: vat.monthlyExemptionSales,
    quarterly: vat.quarterlyExemptionSales, rate: vat.reducedRate,
  }
}
export const vatRules = [vatRule(false), vatRule(true),
  rule('education', '两项教育附加', 'cn-2016-12', '缴纳义务人', '月或季',
    '月 ≤ 10万元或季 ≤ 30万元免征', '不含城建税', '', ['cn-city-tax','cn-2023-12'])]

export const cashRules = [
  rule('annuity', '年金', 'cn-caishui-2013-103', '参加年金计划的职工', '缴费期',
    '个人缴费暂扣 ≤ 计税基数 × 4%', '领取另核', '', ['cn-2018-164']),
  rule('health', '商业健康险', 'cn-caishui-2017-39', '符合条件的投保人', '月或年',
    '实际保费扣除 ≤ 200元/月、2400元/年', '非税优产品不适用'),
  rule('fund', '住房公积金', 'cn-2006-10', '缴存职工', '月',
    '实际缴存扣除 ≤ 规定基数 × 12%', '超限部分另核当地规定'),
]
