import { scopeLabels, type Scope } from './scope'

export default function ScopeBar({ scope, change }: { scope: Scope; change: (scope: Scope) => void }) {
  return <div role="group" className="scope-bar" aria-label="切换范围">
    {(Object.keys(scopeLabels) as Scope[]).map(key =>
      <button key={key} type="button" aria-pressed={key === scope} onClick={() => change(key)}>{scopeLabels[key]}</button>)}
  </div>
}
