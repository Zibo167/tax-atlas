import { parseSafeJson } from '../safeData'
import { createContext, useContext, useEffect, useState } from 'react'
import { transactions } from '../engines/cnVat'

export const SimulationNotice = createContext('')
export const DraftWarning = createContext<((key:string)=>void)|null>(null)
export const DraftScope = createContext<string | null>(null)

export function plannerKey(tool: string, rules: {id: string; version: string; taxYear: number}) {
  return ['taxatlas:planner:v1', tool, rules.id, rules.taxYear, rules.version].join(':')
}

// Accept only the original flat form schema. Complex forms supply their own validator.
export function compatible(sample: unknown, saved: unknown, rawFields: readonly string[] = []): boolean {
  if (typeof saved !== typeof sample || saved == null) return false
  if (typeof saved === 'number') return Number.isFinite(saved) && Math.abs(saved) <= Number.MAX_SAFE_INTEGER
  if (typeof saved !== 'object') return true
  if (!sample || typeof sample !== 'object' || Array.isArray(saved)) return false
  const fields = Object.entries(sample)
  if (Object.keys(saved).length !== fields.length) return false
  return fields.every(([key,initial]) => {
    const v = (saved as Record<string,unknown>)[key]
    // Only opted-in amounts can contain unfinished text. Accept existing numeric drafts too.
    if (rawFields.includes(key)) return typeof v === 'string' || compatible(0,v)
    if (!compatible(initial,v)) return false
    switch (key) {
      case 'state': return ['CA','NY','NYC','TX','FL','WA','DE','NV'].includes(String(v))
      case 'status': return ['single','mfj','hoh'].includes(String(v))
      case 'accountMode': return ['actual','theoretical'].includes(String(v))
      case 'saleMode': return ['yearEnd','longTerm'].includes(String(v))
      case 'funding': return ['wages','savings'].includes(String(v))
      case 'hdhp': case 'employerPlan': case 'hsaEligible': case 'spousePlan': return ['yes','no','unknown'].includes(String(v))
      case 'hsaUse': return ['medical','other','unknown'].includes(String(v))
      case 'transaction': return Object.hasOwn(transactions,String(v))
      case 'mode': return ['annual','monthly','quarterly'].includes(String(v))
      case 'loan': return ['single','both','none'].includes(String(v))
      case 'year': return Number.isInteger(v) && Number(v)>=2023 && Number(v)<=2028
      case 'years': return Number(v)>=0 && Number(v)<=120
      case 'period': return Number.isInteger(v) && Number(v)>=1 && Number(v)<=12
      case 'children': case 'infants': return Number.isInteger(v) && Number(v)>=0 && Number(v)<=20
      default: return true
    }
  })
}

// The provider remounts only when the tool or rules change. Never mirror financial
// inputs to persistent storage, location state or the address bar.
export function usePlannerDraft<T>(slot: string, initial: T, valid?: (saved: unknown) => boolean, override?: Partial<T>, migrate?:(value:unknown)=>unknown) {
  const warn=useContext(DraftWarning)
  const prefix = useContext(DraftScope)
  const key = prefix && prefix + ':' + slot
  const [{loaded,blocked}] = useState(() => {
    try {
      const raw = key && sessionStorage.getItem(key)
      if (raw!==null) {
        const parsed: unknown = parseSafeJson(raw)
        const saved = migrate ? migrate(parsed) : parsed
        if (valid ? valid(saved) : compatible(initial,saved)) {
          return { loaded:(override ? {...saved as T,...override} : saved) as T, blocked:false }
        }
        return {loaded:initial,blocked:true}
      }
    } catch { return {loaded:initial,blocked:true} }
    return {loaded:initial,blocked:false}
  })
  const [value,setValue]=useState<T>(loaded)
  useEffect(() => {
    if (!key) return
    if (blocked) { warn?.(prefix!); return }
    try { sessionStorage.setItem(key,JSON.stringify(value)) }
    catch { warn?.(prefix!) }
  },[key,value,blocked,warn,prefix])
  return [value,setValue] as const
}
