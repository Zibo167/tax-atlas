import { ArrowRight, BookOpen } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useData, type Entry } from './data'
import type { TableEntry } from './libraryIndex'
import RateTable from './RateTable'
import { Badge, Rich } from './Search'

type TablesProps = {
  tables: TableEntry[]
  query: string
  chapterLink: (entry: Entry) => string
  rememberScroll: () => void
}

export default function TablesHub({ tables, query, chapterLink, rememberScroll }: TablesProps) {
  const { entryDraftIds } = useData()
  return <section aria-label="速查表总汇" className="tables-hub">
    <div className="list-head">
      <span role="status">共 <strong>{tables.length}</strong> 张{query ? '匹配速查表' : '速查表'}</span>
      <span>{query ? '按相关度排序' : '按目录排序'}</span>
    </div>
    {tables.map(entry => <article key={entry.id} className="surface table-card" aria-labelledby={'table-' + entry.id}>
      <header>
        <Badge e={entry} />
        <h2 id={'table-' + entry.id}><Rich value={entry.rateTable.caption} q={query} /></h2>
        <Link to={chapterLink(entry)} state={{ fromTables: true }} onClick={rememberScroll}
          aria-describedby={'table-' + entry.id}>查看完整法条 <ArrowRight size={16} /></Link>
        <div className="table-source">
          <BookOpen size={15} />
          <span><Rich value={entry.title} q={query} /></span>
          {entryDraftIds.has(entry.id) && <span className="tag caution">本地草稿</span>}
        </div>
      </header>
      <RateTable table={entry.rateTable} query={query} headingId={'table-' + entry.id} />
    </article>)}
  </section>
}
