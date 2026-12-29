import { incomeRules, validity, vatRules } from './policy'

export function PolicyList({ vat = false }: { vat?: boolean }) {
  return <div className="policy-list" aria-label="分项适用期">
    {(vat ? vatRules : incomeRules).map(rule => <div key={rule.id}>
      <strong>{rule.title}</strong> <span>{validity(rule)}</span>
      <p>{rule.subject} · {rule.period} · {rule.condition}。{rule.exclusions}。</p>
      {rule.references.map(s => <a key={s.id} href={s.url} target="_blank" rel="noreferrer">
        {s.docNumber} · {s.clause}
      </a>)}
    </div>)}
  </div>
}
