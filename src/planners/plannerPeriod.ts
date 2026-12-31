import { createContext, useContext, useEffect } from 'react'

export const PeriodContext=createContext<((year:string)=>void)|null>(null)

export function usePlannerPeriod(year:string|number) {
  const change=useContext(PeriodContext)
  useEffect(()=>{change?.(String(year))},[change,year])
}
