import { parseSafeJson } from './safeData'
import {
  defaultJurisdiction, identities, jurisdictions, normalizeInput, validDate, localDate, dateForYear, roleKeys, siteRoles, reviewLabels,
  type AssessmentScope, type ComplianceInput,
} from './engines/complianceEngine'
import { scopeOf, type Scope } from './scope'

// The initial identity follows the same group and item order as the selector.
export function identityGroups(scope: Scope) {
  const groups = ['个人身份','企业与经营主体']
  return scope==='business' ? groups.reverse() : groups
}

export const presets: {label:string; input:ComplianceInput}[] = [
  {label:'园区公司私卡收款', input:{identity:'cn-small-llc', jurisdiction:'CN-PARK', taxYear:2026,
    scenarios:['cn-private-card','cn-shell','cn-shareholder-loan']}},
  {label:'外资 LLC 漏报 5472', input:{identity:'us-smllc-foreign', jurisdiction:'US-DE', taxYear:2026,
    scenarios:['us-5472','us-shell']}},
  {label:'纽约 F-1 炒股', input:{identity:'us-nra-f1', jurisdiction:'US-NY', taxYear:2026,
    scenarios:['us-f1-183','us-8843']}},
  {label:'西班牙新居民境外资产', input:{identity:'eu-individual', jurisdiction:'EU-ES', taxYear:2026,
    scenarios:['eu-es-assets','eu-es-wealth','eu-es-beckham']}},
]

const conditionKeys = ['identity','jurisdiction','year','taxYear','date','assessmentDate','scenarios',...roleKeys]

export function hasComplianceParams(search: string, hash: string) {
  return [search,hash.slice(1)].some(part => {
    const params = new URLSearchParams(part)
    return conditionKeys.some(key => params.has(key))
  })
}

export function readComplianceParams(search: string, hash: string) {
  // URLSearchParams handles both legacy #?key=value and #key=value after removing '#'.
  const query = new URLSearchParams(search)
  const fragment = new URLSearchParams(hash.slice(1))
  const read = (key: string) => fragment.get(key) ?? query.get(key)
  const firstGroup = identityGroups(scopeOf('/compliance',query))[0]
  const identity = identities.find(i => i.id === fragment.get('identity'))?.id
    ?? identities.find(i => i.id === query.get('identity'))?.id
    ?? identities.find(i => i.group === firstGroup)!.id
  const jurisdiction = jurisdictions.find(j => j.id === read('jurisdiction'))?.id ?? defaultJurisdiction(identity)
  const date = read('date') ?? read('assessmentDate') ?? ''
  const year = read('year') ?? read('taxYear') ?? ''
  const scenarios = fragment.has('scenarios') ? fragment : query
  const assessmentDate=validDate(date) ? date : /^[1-9]\d{3}$/.test(year) ? dateForYear(Number(year)) : localDate()
  return normalizeInput({
    identity,jurisdiction,taxYear:Number(assessmentDate.slice(0,4)),assessmentDate,
    sites:Object.fromEntries(roleKeys.map(k=>[k,read(k)])),
    scenarios:scenarios.getAll('scenarios').flatMap(value => value.split(',')),
  })
}

const draftKey = 'taxatlas:compliance:v1'
type Draft = {input: AssessmentScope; incompleteDate: boolean}

export function loadComplianceDraft(): Draft | undefined {
  try {
    const saved = sessionStorage.getItem(draftKey)
    if (!saved) return
    const {input, incompleteDate} = parseSafeJson(saved) as Draft
    if (!identities.some(i => i.id === input?.identity) ||
        !jurisdictions.some(j => j.id === input.jurisdiction) ||
        !validDate(input.assessmentDate) || !Array.isArray(input.scenarios) ||
        !Number.isInteger(input.taxYear) || input.scenarios.some(s=>typeof s!=='string') ||
        (input.negative!==undefined && (!Array.isArray(input.negative) || input.negative.some(s=>typeof s!=='string'))) ||
        (input.sites!==undefined && (!input.sites || typeof input.sites!=='object' || Array.isArray(input.sites) ||
          Object.entries(input.sites).some(([k,v])=>!Object.hasOwn(siteRoles,k) || !jurisdictions.some(j=>j.id===v)))) ||
        (input.reviews!==undefined && (!input.reviews || typeof input.reviews!=='object' || Array.isArray(input.reviews) ||
          Object.values(input.reviews).some(state=>typeof state!=='string' || !Object.hasOwn(reviewLabels,state)))) ||
        typeof incompleteDate !== 'boolean') return
    return {input:normalizeInput(input), incompleteDate}
  } catch { /* Unavailable storage or malformed draft. */ }
}

export function unreadableComplianceDraft() {
  try { return sessionStorage.getItem(draftKey)!==null && !loadComplianceDraft() } catch { return true }
}

export function saveComplianceDraft(draft?: Draft) {
  try {
    if (draft && unreadableComplianceDraft()) return
    if (draft) sessionStorage.setItem(draftKey, JSON.stringify(draft))
    else sessionStorage.removeItem(draftKey)
  } catch { /* Keep the current form usable without storage. */ }
}

export function complianceHash(input: AssessmentScope) {
  const params = new URLSearchParams({
    identity:input.identity, jurisdiction:input.jurisdiction, year:String(input.taxYear), date:input.assessmentDate,
  })
  for (const key of roleKeys) if (input.sites[key]) params.set(key,input.sites[key]!)
  if (input.scenarios.length) params.set('scenarios',input.scenarios.join(','))
  return '#?' + params
}
