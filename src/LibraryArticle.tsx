import { PolicyList } from './PolicyList'
import { linkLabels, validity } from './policy'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Calculator, CalendarClock, ChevronRight, ExternalLink,
  FileText, List, ShieldAlert, UsersRound,
} from 'lucide-react'
import { plannerNames } from './catalog'
import { useSearchParams } from 'react-router-dom'
import { scopeOf, scoped } from './scope'
import { sources, useData, type Entry } from './data'
import { libraryModules, moduleId } from './libraryModules'
import { BookmarkButton } from './Bookmarks'
import type { Bookmarks } from './useBookmarks'
import RateTable from './RateTable'
import { Rich } from './Search'
import { EquityChecklist } from './EquityChecklist'
import { VatReferences } from './VatReferences'

const toolParams: Record<string, string> = {
  'cn-iit-foreign-ftc': '&section=ftc', 'cn-property-tax': '&section=rental',
  'cn-iit-property-equity-transfer': '&section=rental',
  'us-state-ca': '&state=CA', 'us-state-ny-nyc': '&state=NYC', 'us-state-wa': '&state=WA',
  'us-state-fl': '&state=FL', 'us-state-tx': '&state=TX', 'us-state-nv': '&state=NV', 'us-state-de': '&state=DE',
}

type ArticleProps = {
  entry: Entry
  bookmarks: Bookmarks
  query: string
  previous?: Entry
  next?: Entry
  open: (entry: Entry) => void
}

export default function LibraryArticle({ entry, bookmarks, query, previous, next, open }: ArticleProps) {
  const [params] = useSearchParams()
  const scope = scopeOf('/library',params)
  const { entries, entryDraftIds, cn } = useData()
  const { legalFramework, rateTable, workedCases, journalEntries, taxBookDiffs, complianceRedlines } = entry
  const linkedCalculator = entry.linkedCalculator ?? (entry.id === 'us-state-de' ? 'us-invest-tax' : null)
  const module = libraryModules.find(m => m.id === moduleId(entry))!
  const text = (value: string) => <Rich value={value} q={query} />
  const mixed = entry.id === 'cn-iit-bonus-equity'
  const citations = sources.filter(s => entry.sourceIds.includes(s.id))
  const related = entry.relatedIds.map(id => entries.find(e => e.id === id) ??
    (id === 'cn-vat-timing-diff' ? entries.find(e => e.id === 'cn-acc-cas14-revenue') : undefined))

  // Build the jump links and the numbered sections from the same ordered list.
  const sections: { id: string, label: string, content: ReactNode }[] = []
  if (legalFramework) sections.push({
    id: 'framework', label: '构成要素',
    content: <dl className="framework">
      <div><dt><UsersRound />纳税主体</dt><dd>{text(legalFramework.taxpayer)}</dd></div>
      <div><dt><Calculator />计税依据与公式</dt><dd>{text(legalFramework.taxBaseAndFormula)}</dd></div>
      <div><dt><CalendarClock />时间与申报</dt><dd>{text(legalFramework.timingAndFiling)}</dd></div>
    </dl>,
  })
  if (entry.id === 'cn-iit-bonus-equity') sections.push({
    id: 'equity-check', label: '非上市股权激励分项自查', content: <EquityChecklist/>,
  })
  if (rateTable) sections.push({
    id: 'rates', label: '税率速查表',
    content: <RateTable table={rateTable} query={query} />,
  })
  if (entry.keyRules.length) sections.push({
    id: 'rules', label: '核心规则',
    content: <ul className="key-rules">{entry.keyRules.map((s, i) => <li key={i}>{text(s)}</li>)}</ul>,
  })
  if (entry.nuancesAndPitfalls.length) sections.push({
    id: 'nuances', label: '细枝末节',
    content: <>
      {entry.nuancesAndPitfalls.map((s, i) => {
        const label = s.match(/^【([^】]+)】/)
        return <div className="pitfall" key={i}>
          {label && <h4>{text(label[1])}</h4>}
          {text(s.slice(label?.[0].length ?? 0))}
        </div>
      })}
      {entry.id === 'cn-vat-2026-core' && <p className="small">
        <VatReferences rules={cn} charges/><br/>
        <a className="underline" href="https://shanghai.chinatax.gov.cn/zcfw/zcfgk/zzs/202601/t478908.html" target="_blank" rel="noreferrer">《增值税法实施条例》国务院令第826号</a>
      </p>}
    </>,
  })
  if (workedCases?.length) sections.push({
    id: 'cases', label: '实务演算',
    content: workedCases.map((item, i) => <div className="worked-case" key={i}>
      <h4><span>案例 {String(i + 1).padStart(2, '0')}</span><span>{text(item.title)}</span></h4>
      <dl>
        <div><dt>已知条件</dt><dd>{text(item.facts)}</dd></div>
        <div><dt>演算步骤</dt><dd className="calculation">{text(item.calculation)}</dd></div>
        <div><dt>实务结论</dt><dd>{text(item.takeaway)}</dd></div>
      </dl>
    </div>),
  })
  if (journalEntries?.length) sections.push({
    id: 'journals', label: '会计分录',
    content: journalEntries.map((journal, i) => <div key={i} className="journal">
      <h4>{text(journal.scenario)}</h4>
      {journal.lines.map((line, j) => <div key={j} className={line.side === '贷' ? 'credit' : ''}>
        <b>{line.side}</b><span>{text(line.account)}</span><code>{text(line.amount)}</code>
      </div>)}
    </div>),
  })
  if (taxBookDiffs?.length) sections.push({
    id: 'differences', label: '税会差异',
    content: <div className="table-shell" tabIndex={0} role="region" aria-label="税会差异表">
      <table className="atlas-table">
        <thead><tr><th>事项</th><th>会计口径</th><th>税法口径</th><th>差异与调整</th></tr></thead>
        <tbody>{taxBookDiffs.map((d, i) => <tr key={i}>
          <th scope="row">{text(d.item)}</th><td>{text(d.accounting)}</td><td>{text(d.tax)}</td>
          <td><strong>{text(d.diffType)}</strong><br />{text(d.adjustment)}</td>
        </tr>)}</tbody>
      </table>
    </div>,
  })
  if (complianceRedlines?.length) sections.push({
    id: 'redlines', label: '合规红线',
    content: complianceRedlines.map((s, i) => <div className="redline" key={i}>
      <ShieldAlert size={19} /><p>{text(s)}</p>
    </div>),
  })
  if (citations.length) sections.push({
    id: 'sources', label: '官方来源',
    content: citations.map(s => <div key={s.id} data-source={s.id}><a className="source-link" href={s.url} target="_blank" rel="noopener noreferrer">
      <FileText size={18} />
      <span>{text(s.title)}<small>{text(linkLabels[s.linkType] + ' · ' + s.authority + ' · ' + s.docNumber + ' · ' + validity(s) + (s.clause?' · '+s.clause:''))}</small></span>
      <ExternalLink size={16} />
    </a><Link className="source-record" to={scoped('/studio?tab=sources&source='+s.id,scope)}>工作台记录 · {s.id} →</Link></div>),
  })

  return <article className="entry surface" aria-labelledby="entry-title">
    <header>
      <div className="article-top">
        <div className="breadcrumbs">
          <span>{text(module.title)}</span>
          {entry.chapter && <><ChevronRight />{text(entry.chapter)}</>}
          <ChevronRight />{text(entry.subChapter || entry.taxType)}
          {entryDraftIds.has(entry.id) && <span className="tag caution">本地草稿</span>}
        </div>
        <BookmarkButton entry={entry} bookmarks={bookmarks} />
      </div>
      <h2 id="entry-title">{text(entry.title)}</h2>
      {!!entry.englishTerms.length && <p className="entry-terms">{text(entry.englishTerms.join('  ·  '))}</p>}
      <div className="meta">
        {entry.docNumber && <code>{text(entry.docNumber)}</code>}
        <span className={'entry-status' + (entry.effectiveTo ? ' caution' : '')}>{text(mixed ? "部分政策将到期" : entry.status)}</span>
        {!mixed && <span>{text(entry.effectiveFrom)} 生效</span>}
        {!mixed && entry.effectiveTo && <span>{text(entry.effectiveTo)} 到期</span>}
      </div>
      <p className="summary">{text(entry.summary)}</p>
      {mixed && <PolicyList />}
      {entry.id === 'cn-vat-2026-core' && <PolicyList vat />}
      {!!sections.length && <nav className="entry-toc" aria-label="本篇目录">
        <List size={17} />{sections.map(({ id, label }) => <a key={id} href={'#' + id}>{label}</a>)}
      </nav>}
    </header>
    {sections.map(({ id, label, content }, i) => <section key={id} id={id} aria-labelledby={id + '-title'}>
      <h3 id={id + '-title'}><span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>{label}</h3>
      {content}
    </section>)}
    <div className="entry-topics">
      <span>{text(entry.jurisdiction)} · {text(entry.taxType)} · {text(entry.category)}</span>
      {entry.tags.map((tag, i) => <Link key={i} to={'/library?mode=stream&tag=' + encodeURIComponent(tag)}>
        #{text(tag)}
      </Link>)}
    </div>
    {related.some(Boolean) && <section>
      <h3>相关章节</h3>
      {related.map(r => r && <button className="related-entry" key={r.id} onClick={() => open(r)}>
        <span>{text(r.title)}</span><ChevronRight size={16} />
      </button>)}
    </section>}
    <div className="entry-actions">
      {linkedCalculator && Object.hasOwn(plannerNames, linkedCalculator) &&
        <Link to={scoped('/planners?tool=' + linkedCalculator + (toolParams[entry.id] ?? ''),scope)} className="btn primary">
          <Calculator size={16} />{plannerNames[linkedCalculator]} <ArrowRight size={16} />
        </Link>}
      <Link className="btn" to={'/studio?tab=knowledge&entry=' + entry.id}>编辑或纠错 <ArrowUpRight size={15} /></Link>
    </div>
    {(previous || next) && <nav className="entry-pager" aria-label="连续阅读">
      {previous && <button onClick={() => open(previous)}>
        <span><ArrowLeft size={16} />上一章</span><Rich value={previous.subChapter || previous.title} />
      </button>}
      {next && <button className="next-entry" onClick={() => open(next)}>
        <span>下一章<ArrowRight size={16} /></span><Rich value={next.subChapter || next.title} />
      </button>}
    </nav>}
  </article>
}
