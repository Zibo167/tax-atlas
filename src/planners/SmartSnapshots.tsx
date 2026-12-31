import { parseSafeJson } from '../safeData'
import { draftLabel } from '../engines/ruleResolver'
import { useMemo, useState } from 'react'
import { BookmarkPlus } from 'lucide-react'
import type { CnRules } from '../data'
import { smartDiagnostic, type SmartDiagnosticInput as Input } from '../engines/cnSmartDiagnosticEngine'
import { fmt, housingLabels } from './smartReport'
import { isInput } from './smartInputValidation'
import './snapshots.css'

const storageKey = 'taxatlas:smart-snapshots:v1'
const limit = 3
type Slots = (Input | null)[]
type Props = { input: Input, rules: CnRules, onRestore: (input: Input) => void }


function readSlots() {
  try {
    const saved: unknown = parseSafeJson(window.sessionStorage.getItem(storageKey) ?? '[]')
    if (Array.isArray(saved)) return {
      slots:Array.from({ length:limit },(_,i):Input|null=>isInput(saved[i])?saved[i]:null),
      blocked:saved.length>limit || saved.some(value=>value!==null && !isInput(value)),
    }
  } catch { /* Invalid or blocked session storage. */ }
  return {slots:Array<null>(limit).fill(null),blocked:true}
}

export function SmartSnapshots({ input, rules, onRestore }: Props) {
  const [initial]=useState(readSlots)
  const [slots, setSlots] = useState<Slots>(initial.slots)
  const [memoryOnly, setMemoryOnly] = useState(initial.blocked)
  // Reprice all saved assumptions under the same active rules, including Policy Studio edits.
  const pins = useMemo(() => slots.flatMap((values, index) => values
    ? [{ id: index + 1, values, report: smartDiagnostic(values, rules) }] : []), [slots, rules])
  function save(next: Slots) {
    setSlots(next)
    if (initial.blocked) return
    try {
      if (next.some(Boolean)) window.sessionStorage.setItem(storageKey, JSON.stringify(next))
      else window.sessionStorage.removeItem(storageKey)
      setMemoryOnly(false)
    } catch { setMemoryOnly(true) }
  }
  function actions({ id, values }: typeof pins[number]) {
    return <span className="snapshot-actions">
      <button type="button" aria-label={'恢复快照 ' + id} onClick={() => onRestore({ ...values })}>恢复</button>
      <button type="button" aria-label={'移除快照 ' + id} onClick={() => save(slots.with(id - 1, null))}>移除</button>
    </span>
  }
  const rows: [string, (pin: typeof pins[number]) => string][] = [
    ['年薪及奖金', p => fmt(p.values.annualSalary + p.values.annualBonus)],
    ['副业收入', p => fmt(p.values.sideBusinessIncome)],
    ['住房扣除', p => housingLabels[p.values.housingMode]],
    ['年住房支出', p => fmt(p.values.monthlyHousingSpend * 12)],
  ]
  if (pins.some(p=>p.report.actual)) rows.push(
    ["真实基线 A' 税负", p=>p.report.actual?fmt(p.report.actual.tax):'未填'],
    ["B 相对 A' 新增减税", p=>p.report.actual?fmt(p.report.actual.savingVsB):'未填'])
  if (pins.some(p => p.report.house)) rows.push(['模拟购房价', p => p.report.house ? fmt(p.report.house.price) : '—'])
  rows.push(
    ['现状税负', p => fmt(p.report.baseline.tax)],
    ['最优税负', p => fmt(p.report.best.tax)],
    ['预计节税', p => fmt(p.report.saving)],
    ['方案净现金', p => fmt(p.report.best.net)],
  )
  return <>
    <div className="snapshot-controls">
      <button className="btn" type="button" disabled={pins.length >= limit}
        onClick={() => save(slots.with(slots.indexOf(null), { ...input }))}>
        <BookmarkPlus size={16}/>暂存当前快照 <span aria-hidden="true">{pins.length}/{limit}</span>
      </button>
      <small role="status">
        <span className="sr-only">已暂存 {pins.length} 组，最多 {limit} 组。</span>
        {memoryOnly ? '浏览器存储不可用，快照仅在当前页面有效。' : '快照仅存于本标签页，关闭即清除。'}
      </small>
    </div>
    {pins.length === 1 && <div className="snapshot-panel snapshot-single">
      <strong>快照 {pins[0].id}</strong>
      <span>本人年收入 {fmt(pins[0].report.gross)} · {housingLabels[pins[0].values.housingMode]}</span>
      {actions(pins[0])}
    </div>}
    {pins.length >= 2 && <section className="snapshot-panel">
      <div className="snapshot-heading">
        <h3 id="snapshot-comparison">我的自定义方案对比表{rules.simulationMode === 'assume_extension' && ' · ' + draftLabel}</h3>
        <button type="button" onClick={() => save(Array(limit).fill(null))}>清空快照</button>
      </div>
      <div className="snapshot-scroll">
        <p>表内“现状税负”指未优化假设参照 A，预计节税仅与 A 比较，实际已报情况见原方案 A'。</p>
        <table aria-labelledby="snapshot-comparison">
          <thead><tr><th scope="col">人民币元</th>
            {pins.map(pin => <th scope="col" key={pin.id}>快照 {pin.id}</th>)}
          </tr></thead>
          <tbody>
            {rows.map(([name, format]) => <tr key={name} data-saving={name === '预计节税'}>
              <th scope="row">{name}</th>{pins.map(pin => <td key={pin.id}>{format(pin)}</td>)}
            </tr>)}
            <tr className="snapshot-best">
              <th scope="row">最优方案</th>
              {pins.map(({ id, report }) => <td key={id}>{report.best.id}<span>{report.best.name}</span></td>)}
            </tr>
          </tbody>
          <tfoot><tr><th scope="row">操作</th>
            {pins.map(pin => <td key={pin.id}>{actions(pin)}</td>)}
          </tr></tfoot>
        </table>
      </div>
    </section>}
  </>
}
