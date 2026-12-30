import { usePlannerDraft } from './usePlannerDraft'
import { money } from './format'

export const usd = (value: number) => money(value, '$')

export function useScenario<T extends object>(initial: T, slot='main', override?: Partial<T>) {
  const [p, set] = usePlannerDraft(slot, initial, undefined, override)
  function edit(values: Partial<T>) {
    set(current => ({ ...current, ...values }))
  }
  return { p, set, edit }
}
