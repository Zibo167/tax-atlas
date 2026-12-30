import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import {
  activeRules, baseline, library, mergeEntries, validateEntry, withParameter,
  type Entry, type Region, type Scalar,
} from './studioModel'

type Drafts = Record<Region, Record<string, Scalar>> & { entries: Entry[] }
const storageKey = 'taxatlas:studio:v1'
const empty: Drafts = { cn: {}, us: {}, entries: [] }

// v2.0 persisted only array indices. In v2.1 Hainan precedes the existing policies.
const previousCnPolicies = ['exp-cn-bonus', 'exp-cn-indbiz', 'exp-cn-smallvat', 'exp-cn-slpe', 'exp-cn-equity']
const cnPolicyIds = baseline.cn.expiringPolicies.map(policy => policy.id)

function restoreCnPatch(patch: Drafts['cn'], savedIds = previousCnPolicies, rulesVersion?: string) {
  if (!Array.isArray(savedIds)) throw new Error('无效的到期政策目录')
  // Before v2.2, vatLevyRate meant 2025 and the current rate had a year suffix.
  const housing = 'propertyAndInvestment.secondHandHousing.'
  const oldRates = !rulesVersion && !Object.hasOwn(patch, housing + 'vatLegacyLevyRate')
  return Object.fromEntries(Object.entries(patch).map(([key, value]) => {
    if (oldRates && key === housing + 'vatLevyRate') return [housing + 'vatLegacyLevyRate', value]
    if (oldRates && key === housing + 'vatLevyRate2026') return [housing + 'vatLevyRate', value]
    const match = /^expiringPolicies\.(\d+)\.effectiveTo$/.exec(key)
    if (!match) return [key, value]
    const index = cnPolicyIds.indexOf(savedIds[Number(match[1])])
    if (index < 0) throw new Error('未知的到期政策')
    return ['expiringPolicies.' + index + '.effectiveTo', value]
  }))
}

function readDrafts() {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw === null) return { drafts: empty, storageError: null, raw, blocked:false }
    const warnings: string[] = []
    const drafts: Drafts & { cnPolicyIds?: string[]; cnRulesVersion?: string; usRulesVersion?: string; cnTaxYear?: number; usTaxYear?: number } = JSON.parse(raw)
    for (const region of ['cn', 'us'] as const) {
      const patch = drafts[region]
      if (!patch || Array.isArray(patch) || typeof patch !== 'object') throw new Error('无效的规则草稿')
      // Legacy unversioned drafts belong to the original 2026 dataset.
      const version = drafts[`${region}RulesVersion`]
      const year = drafts[`${region}TaxYear`] ?? 2026
      const rules = baseline[region]
      if (Object.keys(patch).length && (year !== rules.taxYear || (version !== undefined && version !== rules.version))) {
        warnings.push(region.toUpperCase() + ' 用户自定义参数版本或期间不兼容（' + year + ' 年 · ' + (version ?? '旧版') +
          '），已改用站内内置 ' + rules.id + ' · ' + rules.version + '，原记录未覆盖。')
        drafts[region] = {}
        continue
      }
      if (region === 'cn') drafts.cn = restoreCnPatch(patch, drafts.cnPolicyIds, drafts.cnRulesVersion)
      activeRules(region, drafts[region])
    }
    if (!Array.isArray(drafts.entries)) throw new Error('无效的词条草稿')
    drafts.entries.forEach(validateEntry)
    if (new Set(drafts.entries.map(e => e.id)).size !== drafts.entries.length) throw new Error('重复的词条 ID')
    return { drafts: { cn: drafts.cn, us: drafts.us, entries: drafts.entries }, storageError: warnings.join(" ") || null, raw, blocked: !!warnings.length }
  } catch {
    return { drafts: empty, raw:null, blocked:true, storageError: '无法读取本地草稿，已加载本站整理版。请在编辑前检查浏览器存储。' }
  }
}

export function useAtlasState() {
  const [{ drafts, storageError, raw, blocked }, setState] = useState(readDrafts)
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setState(readDrafts())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function commit(next: Drafts) {
    try {
      if (blocked || localStorage.getItem(storageKey) !== raw) {
        const notice = storageError || '本地记录已变化，原记录未覆盖。'
        setState({drafts:next, raw, blocked:true, storageError:notice.includes('仅在当前页面') ? notice : notice + ' 修改仅在当前页面生效。'})
        return
      }
      const serialized = JSON.stringify({ ...JSON.parse(raw ?? '{}'), ...next, cnPolicyIds,
        cnRulesVersion:baseline.cn.version, usRulesVersion:baseline.us.version,
        cnTaxYear:baseline.cn.taxYear, usTaxYear:baseline.us.taxYear })
      localStorage.setItem(storageKey, serialized)
      setState({drafts:next, storageError:null, raw:serialized, blocked:false})
    } catch {
      setState({drafts:next, raw, blocked:false, storageError:'浏览器存储不可用或已满。本次修改仅在当前页面生效，请在离开前导出。'})
    }
  }
  function editRule(region: Region, path: string, value: Scalar) {
    const next = withParameter(region, drafts[region], path, value)
    activeRules(region, next) // Reject invalid proposals before committing anything.
    commit({ ...drafts, [region]: next })
  }
  function resetRules(region: Region) {
    commit({ ...drafts, [region]: {} })
  }
  function saveEntries(rows: Entry[]) {
    rows.forEach(validateEntry)
    commit({ ...drafts, entries: mergeEntries(drafts.entries, rows) })
  }
  function discardEntry(id: string) {
    commit({ ...drafts, entries: drafts.entries.filter(e => e.id !== id) })
  }

  const cnDraft = Object.keys(drafts.cn).length > 0
  const usDraft = Object.keys(drafts.us).length > 0
  const cn = useMemo(() => cnDraft ? activeRules('cn', drafts.cn) : baseline.cn, [cnDraft, drafts.cn])
  const us = useMemo(() => usDraft ? activeRules('us', drafts.us) : baseline.us, [usDraft, drafts.us])
  const entries = useMemo(() => {
    const merged = new Map(library.map(e => [e.id, e]))
    drafts.entries.forEach(e => merged.set(e.id, e))
    return [...merged.values()]
  }, [drafts.entries])
  const entryDraftIds = useMemo(() => new Set(drafts.entries.map(e => e.id)), [drafts.entries])
  return { cn, us, cnDraft, usDraft, entries, storageError, editRule, resetRules, saveEntries, discardEntry, entryDraftIds }
}

export const DataContext = createContext<ReturnType<typeof useAtlasState> | null>(null)

export function useData() {
  const data = useContext(DataContext)
  if (!data) throw new Error('useData requires a DataProvider')
  return data
}
