import type { UsRules } from '../data'
import type { FilingStatus, State } from '../engines/usTaxEngine'
import { Choice, Num } from './Kit'

const percentage = (value: number) => Number((value * 100).toFixed(8))
const statusOptions = { single: '单身 · Single', mfj: '已婚联合申报 · MFJ', hoh: '户主 · HoH' }
const stateOptions = (rules: UsRules) =>
  Object.fromEntries(Object.entries(rules.states).map(([code, s]) => [code, s.nameZh]))

export function Rate({ label, value, onChange, signed = false, max = 1 }: {
  label: string; value: number; onChange: (n: number) => void; signed?: boolean; max?: number
}) {
  return <Num label={label} value={percentage(value)} unit="%" min={signed ? -100 : 0} max={percentage(max)}
    onChange={n => onChange(n / 100)} />
}

type Location = { state: State; status: FilingStatus }

export function Filing({ status, onChange }: {
  status: FilingStatus; onChange: (value: FilingStatus) => void
}) {
  return <Choice label="联邦申报身份" value={status} options={statusOptions}
    onChange={value => onChange(value as FilingStatus)} />
}

export function Residence({ rules, p, edit }: {
  rules: UsRules; p: Location; edit: (value: Partial<Location>) => void
}) {
  return <>
    <Filing status={p.status} onChange={status => edit({ status })} />
    <Choice label="税务居民所在地" value={p.state} options={stateOptions(rules)}
      onChange={value => edit({ state: value as State })} />
  </>
}
