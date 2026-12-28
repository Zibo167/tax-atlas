import type { Entry } from './studioModel'

export const libraryModules = [
  { id: 'T1', tier: 'T1', title: '中国税法' },
  { id: 'ACC', tier: 'T1', title: '中国会计与税会差异' },
  { id: 'US', tier: 'T2-T3', title: '美国联邦与重点州' },
  { id: 'T4', tier: 'T4', title: '欧洲与跨境税收' },
] as const

export function moduleId(entry: Entry): (typeof libraryModules)[number]['id'] {
  if (entry.tier === 'T1') return entry.domain === 'accounting' ? 'ACC' : 'T1'
  return entry.tier === 'T4' ? 'T4' : 'US'
}

export const statutoryTaxes = [
  '增值税', '消费税', '关税', '企业所得税', '个人所得税', '印花税', '房产税', '契税', '土地增值税',
  '城镇土地使用税', '耕地占用税', '资源税', '环境保护税', '城市维护建设税', '车辆购置税', '车船税', '船舶吨税', '烟叶税',
] as const

export function chinaTaxCoverage(entries: readonly Entry[]) {
  // A chapter may cover multiple taxes. Match each label from the start so
  // that 土地增值税 alone cannot give credit for 增值税.
  const labels = entries.filter(e => moduleId(e) === 'T1').flatMap(e => e.taxType.split(/\s*[／/]\s*/))
  const covered = statutoryTaxes.filter(tax => labels.some(label => label.startsWith(tax)))
  return `${covered.length}/${statutoryTaxes.length}`
}
