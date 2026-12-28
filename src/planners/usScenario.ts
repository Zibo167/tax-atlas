import { useState } from 'react'
import { money } from './format'

export const usd = (value: number) => money(value, '$')

export function useScenario<T extends object>(initial: T) {
  const [p, set] = useState(initial)
  function edit(values: Partial<T>) {
    set(current => ({ ...current, ...values }))
  }
  return { p, set, edit }
}
