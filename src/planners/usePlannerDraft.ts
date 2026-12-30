import { createContext, useContext, useEffect, useState } from 'react'
import { transactions } from '../engines/cnVat'

export const DraftScope = createContext<string | null>(null)

export function plannerKey(tool: string, rules: {id: string; version: string; taxYear: number}) {
  return ['taxatlas:planner:v1', tool, rules.id, rules.taxYear, rules.version].join(':')
}

// Accept only the original flat form schema. Complex forms supply their own validator.
function compatible(sample: unknown, saved: unknown): boolean {
  if (typeof saved !== typeof sample || saved == null) return false
  if (typeof saved === 'number') return Number.isFinite(saved) && Math.abs(saved) <= Number.MAX_SAFE_INTEGER
  if (typeof saved !== 'object') return true
  if (!sample || typeof sample !== 'object' || Array.isArray(saved)) return false
  const fields = Object.entries(sample)
  if (Object.keys(saved).length !== fields.length) return false
  return fields.every(([key,initial]) => {
    const v = (saved as Record<string,unknown>)[key]
    if (!compatible(initial,v)) return false
    switch (key) {
      case 'state': return ['CA','NY','NYC','TX','FL','WA','DE','NV'].includes(String(v))
      case 'status': return ['single','mfj','hoh'].includes(String(v))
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
export function usePlannerDraft<T>(slot: string, initial: T, valid?: (saved: unknown) => boolean, override?: Partial<T>) {
  const prefix = useContext(DraftScope)
  const key = prefix && prefix + ':' + slot
  const [value,setValue] = useState<T>(() => {
    try {
      const raw = key && sessionStorage.getItem(key)
      if (raw) {
        const saved: unknown = JSON.parse(raw)
        if (valid ? valid(saved) : compatible(initial,saved)) {
          return (override ? {...saved as T,...override} : saved) as T
        }
      }
    } catch { /* Disabled storage or malformed data. */ }
    return initial
  })
  useEffect(() => {
    if (!key) return
    try { sessionStorage.setItem(key,JSON.stringify(value)) }
    catch { /* Keep the active form usable even in a storage-restricted browser. */ }
  },[key,value])
  return [value,setValue] as const
}
