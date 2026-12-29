import { linkLabels, validity } from './policy'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Bookmark, BookOpen, BookOpenText, Calculator, ChevronDown, ChevronRight,
  ChevronsDownUp, ChevronsUpDown, Columns2, Layers, ListTree, NotebookTabs, RotateCcw, Rows3, Search, Table2, X,
} from 'lucide-react'
import { BookmarkButton } from './Bookmarks'
import { plannerCount } from './catalog'
import { useBookmarks, type Bookmarks } from './useBookmarks'
import { sources, useData, type Entry } from './data'
import FlashReview from './FlashReview'
import LibraryArticle from './LibraryArticle'
import TablesHub from './TablesHub'
import { entryGroup, excerpt, groups, searchAtlas, tableEntries } from './libraryIndex'
import { chinaTaxCoverage, libraryModules, moduleId } from './libraryModules'
import { Badge, Overlay, Rich } from './Search'
import './library.css'

function taxonomy(entries: Entry[]) {
  return libraryModules.flatMap(module => {
    const items = entries.filter(e => moduleId(e) === module.id)
    if (!items.length) return []
    const chapters = new Map<string, Entry[]>()
    for (const item of items) {
      const name = item.chapter || '其他专题'
      if (!chapters.has(name)) chapters.set(name, [])
      chapters.get(name)!.push(item)
    }
    return [{ ...module, items, chapters: [...chapters] }]
  })
}

type TreeProps = {
  modules: ReturnType<typeof taxonomy>
  current: Entry
  open: (entry: Entry) => void
  close?: () => void
  bookmarkFilter?: ReactNode
}

function Contents({ modules, current, open, close, bookmarkFilter }: TreeProps) {
  const tree = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    const panel = tree.current!
    const active = panel.querySelector<HTMLElement>('[aria-current]')
    if (!active) return
    // Also reveal the selection when following a related link or paging into a new volume.
    for (const branch of panel.querySelectorAll('details')) {
      if (branch.contains(active)) branch.open = true
    }
    const offset = active.getBoundingClientRect().top - panel.getBoundingClientRect().top
    if (offset < 0 || offset + active.offsetHeight > panel.clientHeight) {
      panel.scrollTop += offset - panel.clientHeight / 3
    }
  }, [current.id])

  function toggleAll() {
    tree.current!.querySelectorAll('details').forEach(branch => { branch.open = !expanded })
    setExpanded(!expanded)
  }

  return <nav className="contents" aria-label="章节目录">
    <div className="contents-head">
      <h2><ListTree size={18} />章节目录</h2>
      {bookmarkFilter}
      <button onClick={toggleAll} title={expanded ? '全部收起' : '全部展开'}>
        {expanded ? <ChevronsDownUp size={15} /> : <ChevronsUpDown size={15} />}
        {expanded ? '全部收起' : '全部展开'}
      </button>
      {close && <button className="icon-btn" onClick={close} aria-label="关闭目录"><X size={20} /></button>}
    </div>
    <div className="contents-scroll" ref={tree}>
      {modules.map(({ id, title, tier, items, chapters }) => <details className="volume" key={id} open={items.includes(current)}>
        <summary>
          <span className={'volume-tier ' + id}>{tier}</span>
          <span>{title}</span>
          <small>{items.length} 篇</small>
          <ChevronRight size={15} />
        </summary>
        {chapters.map(([name, leaves]) => <details className="chapter" key={name} open={leaves.includes(current)}>
          <summary><ChevronRight size={14} /><span><Rich value={name} /></span><small>{leaves.length}</small></summary>
          <div className="topics">
            {leaves.map(item => <button key={item.id} title={item.title.replaceAll('**', '')}
              aria-current={item === current ? 'page' : undefined} onClick={() => open(item)}>
              <Rich value={item.subChapter?.replace(/（\d+\/\d+ (.+)）$/, ' · $1') || item.title} />
            </button>)}
          </div>
        </details>)}
      </details>)}
    </div>
  </nav>
}

function ResultCards({ results, query, open, bookmarks }: {
  results: Entry[], query: string, open: (e: Entry) => void, bookmarks: Bookmarks
}) {
  const { entryDraftIds } = useData()
  return <section aria-label="检索流">
    <div className="list-head">
      <span role="status">共 <strong>{results.length}</strong> 篇{query ? '匹配词条' : '词条'}</span>
      <span>{query ? '按相关度排序' : '按目录排序'}</span>
    </div>
    <div className="card-stream">
      {results.map(e => <div className="card-row" key={e.id}>
        <button className="surface entry-card" onClick={() => open(e)}>
          <span className="card-meta">
            <Badge e={e} /><Rich value={e.chapter || e.category} q={query} />
            {entryDraftIds.has(e.id) && <span className="tag caution">本地草稿</span>}
          </span>
          <span className="card-title"><Rich value={e.title} q={query} /></span>
          <span className="card-excerpt line-clamp-2"><Rich value={excerpt(e, query)} q={query} /></span>
          {e.docNumber && <code><Rich value={e.docNumber} q={query} /></code>}
          <span className="card-features">
            <span className={'entry-status' + (e.effectiveTo ? ' caution' : '')}><Rich value={e.status} q={query} /></span>
            {e.rateTable && <span><Table2 />速查表</span>}
            {!!e.workedCases?.length && <span><Calculator />演算</span>}
            {!!e.journalEntries?.length && <span><NotebookTabs />分录</span>}
            {!!e.taxBookDiffs?.length && <span><Columns2 />税会差异</span>}
          </span>
        </button>
        <BookmarkButton entry={e} bookmarks={bookmarks} />
      </div>)}
    </div>
  </section>
}

const jurisdictions = new Map<string, string>(libraryModules.map(m => [m.id, m.title]))
jurisdictions.set('T2', groups.T2).set('T3', groups.T3)
const unique = (items: string[]) => [...new Set(items)]
const byCategory = (e: Entry, v: string) => e.category === v ||
  (v === '税会差异' && !!e.taxBookDiffs?.length) || (v === '会计分录' && !!e.journalEntries?.length)

type LibraryMode = 'handbook' | 'stream' | 'tables'

export default function Library() {
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const [drawer, setDrawer] = useState(false)
  const [review, setReview] = useState(false)
  const toolbar = useRef<HTMLDivElement>(null)
  const [toolbarHidden, setToolbarHidden] = useState(false)
  const { entries } = useData()
  const saved = useBookmarks(entries)
  const value = (key: string) => params.get(key) ?? (key === 'entry' ? params.get('id') : null) ?? ''
  const query = value('q').trim()
  const tier = value('tier')
  const onlyBookmarks = value('bookmarks') === '1'
  const mode: LibraryMode = value('mode') === 'tables' ? 'tables'
    : value('mode') === 'stream' || (query && !value('entry')) ? 'stream' : 'handbook'
  const facets = [
    { key: 'group', label: '司法辖区', items: [...jurisdictions.keys()], matches: (e: Entry, v: string) => moduleId(e) === v || entryGroup(e) === v },
    { key: 'category', label: '内容性质', items: unique(entries.map(e => e.category)), matches: byCategory },
    { key: 'status', label: '效力状态', items: unique(entries.map(e => e.status)), matches: (e: Entry, v: string) => e.status === v },
    { key: 'tag', label: '实务标签', items: unique(entries.flatMap(e => e.tags)), matches: (e: Entry, v: string) => e.tags.includes(v) },
  ]
  const filtered = entries.filter(e => (!onlyBookmarks || saved.ids.has(e.id)) && (!tier || e.tier === tier) &&
    facets.every(f => !value(f.key) || f.matches(e, value(f.key))))
  const modules = taxonomy(filtered)
  // Use the same order in the tree, the unranked stream and the chapter pager, including local drafts.
  const ordered = modules.flatMap(m => m.chapters.flatMap(([, items]) => items))
  const requested = entries.find(e => e.id === value('entry'))
  const selected = requested && ordered.includes(requested) ? requested : undefined
  const current = selected ?? ordered[0]
  const { knowledge: results, regulations, tools } = searchAtlas(ordered, query)
  const tables = tableEntries(results)
  const position = ordered.indexOf(current)
  const hasFilters = onlyBookmarks || tier || facets.some(f => value(f.key))
  const resultScroll = useRef({ stream: 0, tables: 0 })

  function updatedParams(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    if ('entry' in changes) next.delete('id')
    for (const [key, v] of Object.entries(changes)) {
      if (v) next.set(key, v)
      else next.delete(key)
    }
    return next
  }
  function change(changes: Record<string, string>, replace = true) {
    if (replace) resultScroll.current = { stream: 0, tables: 0 }
    setParams(updatedParams(changes), { replace })
  }
  function rememberScroll() {
    if (mode !== 'handbook') resultScroll.current[mode] = window.scrollY
  }
  function open(entry: Entry) {
    rememberScroll()
    setDrawer(false)
    if (mode === 'handbook' && entry === current && (!value('entry') || selected)) {
      window.scrollTo(0, 0)
      return
    }
    // A related chapter can belong to a different jurisdiction or category.
    if (ordered.includes(entry)) change({ entry: entry.id, mode: '' }, false)
    else setParams({ entry: entry.id })
  }
  function showMode(next: LibraryMode) {
    if (next === mode) return
    rememberScroll()
    if (next === 'handbook') {
      const first = mode === 'tables' ? tables[0] : results[0]
      change({ mode: '', entry: (selected ?? first ?? current)?.id ?? '', q: first ? value('q') : '' }, false)
    } else change({ mode: next }, false)
  }
  useEffect(() => {
    window.scrollTo(0, mode === 'handbook' ? 0 : resultScroll.current[mode])
  }, [mode, current?.id])
  useEffect(() => {
    // Keep the bookmark filter in reach in the sticky sidebar on long chapters.
    if (mode !== 'handbook' || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(([item]) => setToolbarHidden(!item.isIntersecting),
      { rootMargin: '-76px 0px 0px' })
    observer.observe(toolbar.current!)
    return () => observer.disconnect()
  }, [mode])
  function search(q: string) {
    change({ q, entry: q.trim() ? '' : value('entry') })
  }
  function reset(keepQuery = false) {
    resultScroll.current = { stream: 0, tables: 0 }
    setParams({ ...(keepQuery && query && { q: query }), ...(mode !== 'handbook' && { mode }) }, { replace: true })
  }
  const bookmarks: Bookmarks = {
    ids: saved.ids,
    toggle(id) {
      saved.toggle(id)
      if (onlyBookmarks && id === value('entry')) {
        const remaining = ordered.find(e => e.id !== id)
        change({ entry: remaining?.id ?? '' })
      }
    },
  }
  const bookmarkFilter = <button className="filter-pill bookmark-filter" aria-pressed={onlyBookmarks}
    data-active={onlyBookmarks} onClick={() => {
      setDrawer(false)
      const keepEntry = onlyBookmarks || saved.ids.has(value('entry'))
      change({ bookmarks: onlyBookmarks ? '' : '1', entry: keepEntry ? value('entry') : '' })
    }}>
    <Bookmark size={15} fill={onlyBookmarks ? 'currentColor' : 'none'} />仅看收藏 ({saved.ids.size})
  </button>

  function renderBody() {
    if (mode === 'handbook' && value('entry') && !selected) {
      return <div className="surface empty" role="status">
        {requested ? <>
          <p>当前筛选范围不包含此词条。</p>
          <button className="btn mt-4" onClick={() => open(requested)}>清除筛选并阅读</button>
        </> : <>
          <p>未找到此词条，请检查链接或在目录中重新选择。</p>
          <button className="btn mt-4" onClick={() => reset()}>查看全部词条</button>
        </>}
      </div>
    }
    if (mode === 'stream' && query && !hasFilters && (regulations.length || tools.length || results.length)) {
      return <>
        {!!regulations.length && <section className="surface atlas-hits">
          <h2>法规</h2>
          {regulations.map(s => <a key={s.id} href={s.url} target="_blank" rel="noreferrer">
            <strong>{s.docNumber} · {linkLabels[s.linkType]} ↗</strong>
            <span>{s.authority} · {validity(s)}</span>
            <span>{s.title} {s.clause}</span>
          </a>)}
        </section>}
        {!!tools.length && <section className="surface atlas-hits">
          <h2>工具</h2>
          {tools.map(t => <Link key={t.to} to={t.to}>{t.title} →</Link>)}
        </section>}
        {!!results.length && <><h2 className="search-group">解读</h2>
          <ResultCards results={results} query={query} open={open} bookmarks={bookmarks} /></>}
      </>
    }
    if (!current || (mode === 'stream' && !results.length) || (mode === 'tables' && !tables.length)) {
      const item = mode === 'tables' ? '速查表' : '词条'
      return <div className="surface empty" role="status">
        <p>{onlyBookmarks && !saved.ids.size ? '尚未收藏词条。点击词条标题旁的书签即可收藏。'
          : '没有匹配的' + item + '，请调整关键词或筛选条件。'}</p>
        <button className="btn mt-4" onClick={() => reset()}>查看全部{item}</button>
      </div>
    }
    if (mode === 'stream') return <ResultCards results={results} query={query} open={open} bookmarks={bookmarks} />
    if (mode === 'tables') return <TablesHub tables={tables} query={query} rememberScroll={rememberScroll}
      chapterLink={e => '?' + updatedParams({ entry: e.id, mode: '' })} />

    const treeProps = { modules, current, open }
    return <>
      {state?.fromTables ? <button className="back-to-stream" onClick={() => showMode('tables')}>
        <ArrowLeft size={15} />返回速查表总汇（{tables.length}）</button>
        : query && <button className="back-to-stream" onClick={() => showMode('stream')}>
          <ArrowLeft size={15} />返回检索结果（{results.length}）</button>}
      <div className="library-body">
        <aside><Contents {...treeProps} bookmarkFilter={toolbarHidden && bookmarkFilter} /></aside>
        <button className="mobile-contents" aria-haspopup="dialog" aria-expanded={drawer} onClick={() => setDrawer(true)}>
          <BookOpenText size={17} />章节目录<span>{position + 1} / {ordered.length}</span><ChevronDown size={16} />
        </button>
        {drawer && <Overlay drawer title="章节目录" close={() => setDrawer(false)}>
          <Contents {...treeProps} bookmarkFilter={bookmarkFilter} close={() => setDrawer(false)} />
        </Overlay>}
        <LibraryArticle key={current.id} entry={current} bookmarks={bookmarks} query={query} open={open}
          previous={ordered[position - 1]} next={ordered[position + 1]} />
      </div>
    </>
  }

  return <>
    <div className="library-heading">
      <img src="/art/codex.svg" className="engraving" alt="" />
      <div className="library-title">
        <div className="eyebrow">Encyclopedia</div>
        <h1>财税百科</h1>
      </div>
      <div className="library-stats">
        <span><b>{entries.length}</b> 篇词条</span>
        <span><b>{tableEntries(entries).length}</b> 张速查表</span>
        <Link to="/studio?tab=sources"><b>{sources.length}</b> 条官方来源</Link>
        <Link to="/planners"><b>{plannerCount}</b> 个计算器</Link>
        <span>中国税种 <b>{chinaTaxCoverage(entries)}</b></span>
      </div>
      <button className="btn review-trigger" aria-haspopup="dialog" onClick={() => setReview(true)}>
        <Layers size={16} />坑点速刷
      </button>
      <div className="library-mode" role="group" aria-label="阅读模式">
        <button aria-pressed={mode === 'handbook'} onClick={() => showMode('handbook')}><BookOpen size={16} />百科目录</button>
        <button aria-pressed={mode === 'stream'} onClick={() => showMode('stream')}><Rows3 size={16} />检索流</button>
        <button aria-pressed={mode === 'tables'} onClick={() => showMode('tables')}><Table2 size={16} />速查表总汇</button>
      </div>
    </div>
    {review && <FlashReview entries={entries} close={() => setReview(false)} onRead={entry => {
      rememberScroll()
      setParams({ entry: entry.id })
      window.scrollTo(0, 0)
    }} />}
    <div className="library-tools" ref={toolbar}>
      <div className="searchbar">
        <Search size={19} />
        <input value={value('q')} onChange={e => search(e.target.value)}
          placeholder={mode === 'tables' ? '搜索表格或来源词条' : '搜索词条、文号或税率'} aria-label="搜索知识库" />
        {value('q') && <button className="icon-btn" onClick={() => search('')} aria-label="清空搜索"><X size={16} /></button>}
      </div>
      <div className="filters">
        {facets.map(({ key, label, items }) => {
          const group = key === 'group'
          const selected = value(key)
          const display = (v: string) => group ? jurisdictions.get(v) : v
          return <label className="filter-pill" key={key} data-active={!!selected || (group && !!tier)}>
            <span>{display(selected) || (group && tier ? tier + ' 全部专题' : label)}</span><ChevronDown size={14} />
            <select aria-label={label} value={selected || (group && tier ? 'tier' : '')} onChange={e => {
              change({ [key]: e.target.value, entry: '', ...(group && { tier: '' }) })
            }}>
              <option value="">全部{label}</option>
              {group && tier && <option value="tier" disabled>{tier} 全部专题</option>}
              {items.map(v => <option key={v} value={v}>{display(v)}</option>)}
            </select>
          </label>
        })}
        {hasFilters && <button className="icon-btn" title="重置筛选" aria-label="重置筛选" onClick={() => reset(true)}>
          <RotateCcw size={16} />
        </button>}
      </div>
      {bookmarkFilter}
    </div>
    {renderBody()}
  </>
}
