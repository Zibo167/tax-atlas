import type { Audience } from './audienceTopics'

export type Scope = 'all' | Audience
export const scopeLabels = { all: '全部', personal: '个人与家庭', business: '企业与经营' }

export function scopeOf(path: string, params: URLSearchParams): Scope {
  if (path === '/personal' || path === '/business') return path.slice(1) as Audience
  const scope = params.get('scope')
  return scope === 'personal' || scope === 'business' ? scope : 'all'
}

export function scoped(path: string, scope: Scope) {
  if (scope === 'all') return path
  const [base, hash] = path.split('#')
  return base + (base.includes('?') ? '&' : '?') + 'scope=' + scope + (hash ? '#' + hash : '')
}

export const filterKeys = ['group', 'tier', 'category', 'status', 'tag', 'topic', 'year', 'kind', 'bookmarks']
export function discoveryPath(path: string, params: URLSearchParams, q = params.get('q') ?? '') {
  const next = new URLSearchParams()
  if (q) next.set('q', q)
  for (const key of filterKeys) if (params.get(key)) next.set(key, params.get(key)!)
  return path + (next.size ? '?' + next : '')
}
