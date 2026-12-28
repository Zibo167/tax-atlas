import type { EntryRateTable } from './studioModel'
import { Rich } from './Search'

// In the hub the heading stays above the horizontal scroll area on small screens.
export default function RateTable({ table, query, headingId }: {
  table: EntryRateTable
  query: string
  headingId?: string
}) {
  const text = (value: string) => <Rich value={value} q={query} />
  return <div className="table-shell" tabIndex={0} role="region" aria-label="速查表" aria-labelledby={headingId}>
    <table className="atlas-table tabular-nums" aria-labelledby={headingId}>
      {!headingId && <caption>{text(table.caption)}</caption>}
      <thead><tr>{table.columns.map((column, i) => <th key={i} scope="col">{text(column)}</th>)}</tr></thead>
      <tbody>{table.rows.map(([first, ...cells], i) => <tr key={i}>
        <th scope="row">{text(first)}</th>{cells.map((cell, j) => <td key={j}>{text(cell)}</td>)}
      </tr>)}</tbody>
    </table>
  </div>
}
