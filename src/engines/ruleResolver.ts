import type { CnRules } from '../data'
import official from '../../data/rules/cn-2026.json'

export const draftLabel = '草稿假设（非正式有效期）'
export type SimulationMode = 'official' | 'assume_extension'
export type RuleStatus = 'verified_active' | 'published_not_yet_effective' | 'expired'
  | 'pending_review' | 'draft_assumption' | 'not_applicable'
export type RulePeriod = number | string | { from: string; to: string }
export interface RuleResolution {
  key: string
  status: RuleStatus
  reason: string
  effectiveFrom: string
  effectiveTo: string
  officialTo: string
  sourceIds: string[]
  applicable: boolean
}
interface Request {
  key: string
  jurisdiction: string
  period: RulePeriod
  facts?: { eligible?: boolean | null; transition?: boolean; evidence?: boolean }
  rules: CnRules
  mode?: SimulationMode
}

const dates = (period: RulePeriod) => typeof period === 'number' || (typeof period === 'string' && /^\d{4}$/.test(period))
  ? { from: period + '-01-01', to: period + '-12-31' }
  : typeof period === 'string' ? { from: period, to: period } : period

function valid(date: string) {
  if (/^[1-9]\d{3}-(01-01|12-31)$/.test(date)) return true
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date))
    && new Date(date).toISOString().startsWith(date)
}

// Coverage starts for continuation notices reflect the model's historical window.
// A local edit can shorten, but cannot move, the published end date.
function coverage(key: string, r: CnRules, historical: boolean) {
  switch (key) {
    case 'exp-cn-bonus': return { ...r.annualBonusSeparate, sourceIds: ['cn-2023-30'] }
    case 'exp-cn-indbiz': return { ...r.individualBusiness, sourceIds: ['cn-2023-12'] }
    case 'exp-cn-slpe': return { ...r.smallLowProfitEnterprise, sourceIds: ['cn-2023-12'] }
    case 'exp-cn-equity': return { effectiveFrom: '2023-01-01', effectiveTo: r.propertyAndInvestment.equityIncentiveEffectiveTo,
      enabled: r.propertyAndInvestment.equityIncentiveSeparateEnabled, sourceIds: ['cn-2023-25'] }
    case 'exp-cn-hainan-15': return { effectiveFrom: '2025-01-01', effectiveTo: r.smartPlanning.hainanEffectiveTo,
      sourceIds: ['cn-caishui-2025-4'] }
    case 'exp-cn-smallvat': return historical
      ? { ...r.smallScaleVat.historical, sourceIds: ['cn-2023-1', 'cn-2023-19'] }
      : { ...r.smallScaleVat, sourceIds: ['cn-npc-vat-law-2026', 'cn-2026-10'] }
  }
}

export function resolveRule({ key, jurisdiction, period, rules, facts = {}, mode = rules.simulationMode }: Request): RuleResolution {
  const { from, to } = dates(period)
  const historical = key === 'exp-cn-smallvat' && from < official.smallScaleVat.effectiveFrom
  const policy = coverage(key, rules, historical)
  const radar = rules.expiringPolicies.find(p => p.id === key)
  const published = official.expiringPolicies.find(p => p.id === key)
  const sourceIds = policy?.sourceIds ?? []
  const officialTo = historical ? official.smallScaleVat.historical.effectiveTo : published?.effectiveTo ?? ''
  const effectiveFrom = policy?.effectiveFrom ?? ''
  const officialFrom = coverage(key, official, historical)?.effectiveFrom ?? ''
  const ends = [policy?.effectiveTo ?? '', radar?.effectiveTo ?? '', officialTo]
  if (historical) ends.push(rules.smallScaleVat.effectiveTo)
  const effectiveTo = ends.sort()[0]
  const result = (status: RuleStatus, reason: string): RuleResolution => ({
    key, status, reason, sourceIds, effectiveFrom, effectiveTo, officialTo,
    applicable: status === 'verified_active' || status === 'draft_assumption',
  })
  if (jurisdiction !== 'CN' || rules.jurisdiction !== jurisdiction || facts.eligible === false)
    return result('not_applicable', '辖区或纳税人条件不符，暂停优惠。')
  if (!policy || !published || !radar || effectiveFrom < officialFrom || ![from, to, effectiveFrom, ...ends].every(valid) || to < from ||
      facts.evidence === false || facts.eligible === null || !sourceIds.every(id => rules.sourceIds?.includes(id)))
    return result('pending_review', '期间、资格或法规依据待复核，暂停测算。')
  if ('enabled' in policy && !policy.enabled) return result('not_applicable', '当前参数已关闭该优惠。')
  if (to < effectiveFrom) return result('published_not_yet_effective', '所测期间早于本规则覆盖起日，历史政策另核。')
  if (facts.transition || from.slice(0, 4) !== to.slice(0, 4) || from < effectiveFrom || (from <= effectiveTo && to > effectiveTo))
    return result('pending_review', '适用期不足全期、跨年或存在过渡条件，请分期复核，暂停整期测算。')
  // VAT regimes have separate collection rules and cannot be rolled forward.
  if (mode === 'assume_extension' && key !== 'exp-cn-smallvat')
    return result('draft_assumption', draftLabel + '，按优惠延续试算。')
  if (from > effectiveTo) return result('expired', (effectiveTo < officialTo ? '本地设定期限' : '已核期限') + '已到期，暂停优惠。')
  return result('verified_active', '所测期间在已核有效期内。')
}

export function cnRule(rules: CnRules, key: string, period: RulePeriod = rules.taxYear) {
  return resolveRule({ key, jurisdiction: 'CN', period, rules })
}

export function annualRule(rules: CnRules, key: string) {
  const resolution = cnRule(rules, key)
  if (resolution.status === 'pending_review') throw new RangeError(resolution.reason)
  return resolution
}

const outcomes: Record<string, string> = {
  'exp-cn-bonus': '奖金并入综合所得估算。',
  'exp-cn-indbiz': '按未减半的经营所得税估算。',
  'exp-cn-slpe': '按标准企业税率估算，其他优惠另核。',
  'exp-cn-equity': '激励并入综合所得估算。',
  'exp-cn-hainan-15': '不计海南人才减免。',
}
export const diagnosticKeys = ['exp-cn-bonus', 'exp-cn-hainan-15', 'exp-cn-indbiz', 'exp-cn-slpe']

export function ruleNotices(rules: CnRules, keys = diagnosticKeys) {
  return keys.flatMap(key => {
    const r = cnRule(rules, key)
    if (r.status === 'verified_active' || r.status === 'draft_assumption') return []
    const detail = r.status === 'pending_review' ? '' : outcomes[key]
    return [(official.expiringPolicies.find(p => p.id === key)?.title ?? key) + ' · ' + r.reason + detail +
      '（' + r.sourceIds.join('、') + '，测算截止 ' + r.effectiveTo + '，官方截止 ' + r.officialTo + '）']
  })
}

export function radarPolicies(cn: CnRules) {
  return cn.expiringPolicies.map(p => {
    const resolution = cnRule(cn, p.id)
    return { ...p, effectiveTo: resolution.effectiveTo, localTo: p.effectiveTo, resolution }
  })
}
