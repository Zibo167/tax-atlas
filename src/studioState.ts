import { parseSafeJson, maxDraftBytes, checkSize } from './safeData'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import {
  activeRules, baseline, usByYear, type UsYear, library, mergeEntries, validateEntry, withParameter,
  type Entry, type Region, type Scalar,
} from './studioModel'

type Drafts = Record<Region, Record<string, Scalar>> & { us2027: Record<string, Scalar>; entries: Entry[] }
const storageKey = 'taxatlas:studio:v1'
const empty: Drafts = { cn: {}, us: {}, us2027: {}, entries: [] }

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
    const drafts = parseSafeJson(raw,maxDraftBytes) as Drafts & { us2027RulesVersion?: string; cnPolicyIds?: string[]; cnRulesVersion?: string; usRulesVersion?: string; cnTaxYear?: number; usTaxYear?: number }
    const allowed=['cn','us','us2027','entries','cnPolicyIds','cnRulesVersion','usRulesVersion','us2027RulesVersion','cnTaxYear','usTaxYear']
    if (!drafts || Object.entries(drafts).some(([k,v])=>!allowed.includes(k) ||
        (k.endsWith('RulesVersion') && typeof v!=='string') || (k.endsWith('TaxYear') && !Number.isInteger(v))) ||
        (drafts.cnPolicyIds!==undefined && (!Array.isArray(drafts.cnPolicyIds) ||
          drafts.cnPolicyIds.some(id=>typeof id!=='string') || new Set(drafts.cnPolicyIds).size!==drafts.cnPolicyIds.length)) ||
        drafts.us2027===null) throw new Error('异常的草稿元数据')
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
    drafts.us2027 ??= {}
    if (typeof drafts.us2027 !== 'object' || Array.isArray(drafts.us2027)) throw new Error('无效的年度草稿')
    if (Object.keys(drafts.us2027).length && drafts.us2027RulesVersion !== usByYear[2027].version) {
      warnings.push('2027 美国草稿版本不兼容，已回到该年内置参数，原记录未覆盖。')
      drafts.us2027 = {}
    }
    activeRules('us', drafts.us2027, 2027)
    if (!Array.isArray(drafts.entries)) throw new Error('无效的词条草稿')
    drafts.entries.forEach(validateEntry)
    if (new Set(drafts.entries.map(e => e.id)).size !== drafts.entries.length) throw new Error('重复的词条 ID')
    return { drafts: { cn: drafts.cn, us: drafts.us, us2027: drafts.us2027, entries: drafts.entries }, storageError: warnings.join(" ") || null, raw, blocked: !!warnings.length }
  } catch {
    return { drafts: empty, raw:null, blocked:true, storageError: '无法读取本地草稿，已加载本站整理版。请在编辑前检查浏览器存储。' }
  }
}

export function useAtlasState() {
  // Keep explicit choices local to this tab. Never import them from a rules draft.
  const [usYear, setUsYear] = useState<UsYear>(() => {
    try { return sessionStorage.getItem('taxatlas:usYear') === '2027' ? 2027 : 2026 } catch { return 2026 }
  })
  const [assumeExtension, setAssumeExtension] = useState(() => {
    try { return sessionStorage.getItem('taxatlas:assumeExtension') === 'yes' } catch { return false }
  })
  useEffect(() => {
    try {
      if (assumeExtension) sessionStorage.setItem('taxatlas:assumeExtension', 'yes')
      else sessionStorage.removeItem('taxatlas:assumeExtension')
      if (usYear === 2027) sessionStorage.setItem('taxatlas:usYear', '2027')
      else sessionStorage.removeItem('taxatlas:usYear')
    } catch { /* In-memory selection still works when storage is unavailable. */ }
  }, [assumeExtension, usYear])
  const usSlot = usYear === 2027 ? 'us2027' : 'us'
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
      const serialized = JSON.stringify({ ...next, cnPolicyIds,
        cnRulesVersion:baseline.cn.version, usRulesVersion:baseline.us.version, us2027RulesVersion:usByYear[2027].version,
        cnTaxYear:baseline.cn.taxYear, usTaxYear:baseline.us.taxYear })
      checkSize(serialized,maxDraftBytes)
      localStorage.setItem(storageKey, serialized)
      setState({drafts:next, storageError:null, raw:serialized, blocked:false})
    } catch {
      setState({drafts:next, raw, blocked:false, storageError:'浏览器存储不可用或已满。本次修改仅在当前页面生效，请在离开前导出。'})
    }
  }
  function editRule(region: Region, path: string, value: Scalar) {
    const slot = region === 'us' ? usSlot : region
    const next = withParameter(region, drafts[slot], path, value, usYear)
    activeRules(region, next, usYear) // Reject invalid proposals before committing anything.
    commit({ ...drafts, [slot]: next })
  }
  function resetRules(region: Region) {
    if (region === 'cn') setAssumeExtension(false)
    commit({ ...drafts, [region === 'us' ? usSlot : region]: {} })
  }
  function saveEntries(rows: Entry[]) {
    rows.forEach(validateEntry)
    const entries=mergeEntries(drafts.entries, rows)
    checkSize(JSON.stringify({entries}),maxDraftBytes)
    commit({ ...drafts, entries })
  }
  function discardEntry(id: string) {
    commit({ ...drafts, entries: drafts.entries.filter(e => e.id !== id) })
  }

  const cnDraft = assumeExtension || Object.keys(drafts.cn).length > 0
  const usPatch = drafts[usSlot]
  const usDraft = Object.keys(usPatch).length > 0
  const cn = useMemo(() => {
    const current = cnDraft ? activeRules('cn', drafts.cn) : baseline.cn
    return assumeExtension ? { ...current, simulationMode: 'assume_extension' as const } : current
  }, [cnDraft, drafts.cn, assumeExtension])
  const us = useMemo(() => usDraft ? activeRules('us', usPatch, usYear) : usByYear[usYear], [usDraft, usPatch, usYear])
  const entries = useMemo(() => {
    const merged = new Map(library.map(e => [e.id, e]))
    drafts.entries.forEach(e => merged.set(e.id, e))
    return [...merged.values()]
  }, [drafts.entries])
  const entryDraftIds = useMemo(() => new Set(drafts.entries.map(e => e.id)), [drafts.entries])
  return { cn, us, cnDraft, usDraft, usYear, setUsYear, assumeExtension, setAssumeExtension, entries, storageError, editRule, resetRules, saveEntries, discardEntry, entryDraftIds }
}

export const DataContext = createContext<ReturnType<typeof useAtlasState> | null>(null)

export function useData() {
  const data = useContext(DataContext)
  if (!data) throw new Error('useData requires a DataProvider')
  return data
}
