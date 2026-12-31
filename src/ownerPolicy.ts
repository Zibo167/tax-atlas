import config from '../data/rules/cn-owner-2026.json'
import { sources } from './studioModel'

export const ownerPolicy = config
export const ownerRules = config.rules.map(rule => {
  const references = sources.filter(s => s.id === rule.sourceId)
  return {...rule,references}
})

// This is an annual model. Both versions of the housing regulation are needed
// when a revision falls within the year. A missing reference never grants eligibility.
export function reviewedFor(year: string, key: string, directory = ownerRules) {
  const rule = directory.find(r => r.key === key)
  const s = rule?.references[0]
  const start = key==='fund' ? '2026-09-20' : year+'-01-01'
  const end = key==='fundOld' ? '2026-09-19' : year+'-12-31'
  return year === String(config.taxYear) && !!s && s.id===rule?.sourceId && s.linkType === 'direct' &&
    !!s.linkCheckedAt && !!s.contentReviewedAt && !!s.clause && s.linkStatus === 'opened' &&
    (!rule.contentReviewedAt || s.contentReviewedAt >= rule.contentReviewedAt) &&
    (!s.effectiveFrom || s.effectiveFrom <= start) &&
    (!s.effectiveTo || s.effectiveTo >= end)
}
