import { useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, Download, FilePlus2, Plus, Save, Trash2, Upload, X } from 'lucide-react'
import { plannerNames } from './catalog'
import { sources, useData, type Entry } from './data'
import { cleanEntryDraft, downloadFile, library, officialById, parseEntries, toMarkdown } from './studioModel'

function newEntry(): Entry {
  const now = new Date()
  const date = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  return {
    id: '', title: '', taxType: '', summary: '', tier: 'T1', domain: 'tax', jurisdiction: 'CN',
    status: '现行有效', category: '税法核心', englishTerms: [], tags: [], docNumber: '',
    linkedCalculator: null, effectiveFrom: date, effectiveTo: null, keyRules: [],
    nuancesAndPitfalls: [], sourceIds: [], relatedIds: [],
  }
}

function issueUrl(entry: Entry) {
  const original = officialById.get(entry.id)
  const kind = original ? '纠错' : '投稿'
  const body = [
    '## ' + kind + ' · ' + entry.id,
    entry.tier + ' / ' + entry.jurisdiction + ' / ' + entry.taxType,
    original ? '## 现有摘要\n' + original.summary : '',
    '## 建议内容\n' + entry.summary,
    '## 依据\n' + entry.docNumber,
    ...sources.filter(s => entry.sourceIds.includes(s.id)).map(s => '- ' + s.url),
    '## 适用时间\n' + entry.effectiveFrom + ' 至 ' + (entry.effectiveTo || '长期'),
    '## 变更理由与核验说明\n请补充具体修改位置及原文依据，移除个人财务信息。',
  ].filter(Boolean).join('\n\n')
  const params = new URLSearchParams({ title: '[' + kind + '] ' + entry.title, body })
  return 'https://github.com/Zibo167/tax-atlas/issues/new?' + params
}

function replace<T>(items: T[], index: number, item: T) {
  return items.map((current, i) => i === index ? item : current)
}

function JournalEditor({ entry, update }: { entry: Entry; update: (change: Partial<Entry>) => void }) {
  const journals = entry.journalEntries ?? []
  const diffs = entry.taxBookDiffs ?? []
  const diffNames = { item: '事项', diffType: '差异类型', accounting: '会计口径', tax: '税法口径', adjustment: '纳税调整方向' }
  const line = (side: string) => ({ side, account: '', amount: '' })
  return <>
    <div className="ps-editorhead">
      <h3>会计分录 · {journals.length}</h3>
      <button type="button" className="btn" onClick={() => update({
        journalEntries: [...journals, { scenario: '', lines: [line('借'), line('贷')] }],
      })}><Plus size={15} />添加分录</button>
    </div>
    {journals.map((j, i) => {
      const setLines = (lines: typeof j.lines) => update({ journalEntries: replace(journals, i, { ...j, lines }) })
      return <fieldset key={i} className="ps-journal">
        <div className="ps-editorhead"><strong>分录 {i + 1}</strong>
          <button type="button" aria-label="移除分录" onClick={() => update({
            journalEntries: journals.filter((_, n) => n !== i),
          })}><Trash2 size={16} /></button></div>
        <input aria-label="业务场景" placeholder="业务场景" value={j.scenario} onChange={e => update({
          journalEntries: replace(journals, i, { ...j, scenario: e.target.value }),
        })} />
        {j.lines.map((item, n) => {
          const onChange = (patch: Partial<typeof item>) => setLines(replace(j.lines, n, { ...item, ...patch }))
          return <div className="ps-line" key={n}>
            <select aria-label="借贷方向" value={item.side} onChange={e => onChange({ side: e.target.value })}>
              <option>借</option><option>贷</option>
            </select>
            <input aria-label="会计科目" placeholder="科目" value={item.account} onChange={e => onChange({ account: e.target.value })} />
            <input aria-label="金额" placeholder="金额" value={item.amount} onChange={e => onChange({ amount: e.target.value })} />
            <button type="button" aria-label="移除科目" onClick={() => setLines(j.lines.filter((_, k) => k !== n))}><X size={16} /></button>
          </div>
        })}
        <button className="btn" type="button" onClick={() => setLines([...j.lines, line('贷')])}><Plus size={14} />添加科目</button>
      </fieldset>
    })}
    <div className="ps-editorhead">
      <h3>税会差异 · {diffs.length}</h3>
      <button type="button" className="btn" onClick={() => update({
        taxBookDiffs: [...diffs, { item: '', accounting: '', tax: '', diffType: '', adjustment: '' }],
      })}><Plus size={15} />添加差异</button>
    </div>
    {diffs.map((d, i) => <fieldset className="ps-journal" key={i}>
      <div className="ps-editorhead"><strong>差异 {i + 1}</strong>
        <button type="button" aria-label="移除差异" onClick={() => update({
          taxBookDiffs: diffs.filter((_, n) => n !== i),
        })}><Trash2 size={16} /></button></div>
      <div className="ps-grid">
        {(Object.keys(diffNames) as (keyof typeof diffNames)[]).map(k => <label key={k}>
          {diffNames[k]}<input value={d[k]} onChange={e => update({
            taxBookDiffs: replace(diffs, i, { ...d, [k]: e.target.value }),
          })} />
        </label>)}
      </div>
    </fieldset>)}
  </>
}

function EntryForm({ initial, onSelect }: { initial?: Entry; onSelect: (id: string) => void }) {
  const { entries, entryDraftIds, discardEntry, saveEntries } = useData()
  const [entry, setEntry] = useState(initial ?? newEntry)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const draft = !!initial && entryDraftIds.has(initial.id)
  function update(change: Partial<Entry>) {
    setEntry({ ...entry, ...change })
    setMessage('')
    setError('')
  }
  function save(event: FormEvent) {
    event.preventDefault()
    try {
      if (!initial && entries.some(e => e.id === entry.id)) throw new Error('ID 已使用。请换用其他 ID 或选择相应词条编辑。')
      const clean = cleanEntryDraft(entry)
      saveEntries([clean])
      setEntry(clean)
      setMessage('已保存，知识库与搜索结果已同步')
      if (!initial) onSelect(clean.id)
    } catch (err) { setError((err as Error).message) }
  }
  function discard() {
    if (!window.confirm('确认移除此词条的本地修改？')) return
    discardEntry(entry.id)
    const original = officialById.get(entry.id)
    if (original) {
      setEntry(original)
      setMessage('已恢复原词条')
      setError('')
    } else onSelect(library[0].id)
  }
  function group(field: 'status' | 'category' | 'jurisdiction' | 'domain' | 'tier', title: string) {
    return <label>{title}
      <select value={entry[field]} onChange={e => update({ [field]: e.target.value })}>
        {[...new Set(entries.map(e => e[field]).concat(entry[field]))].sort().map(k => <option key={k}>{k}</option>)}
      </select>
    </label>
  }
  function list(field: 'englishTerms' | 'tags' | 'relatedIds', title: string) {
    return <label>{title}
      <input value={entry[field].join(',')} placeholder="用逗号分隔" onChange={e => update({ [field]: e.target.value.split(/[,，]/) })} />
    </label>
  }
  return <form className="ps-pad ps-form" onSubmit={save}>
    <div className="ps-editorhead">
      <h2>{!initial ? '新增词条' : draft ? '编辑本地草稿' : '编辑词条'}</h2>
      {initial && <Link to={'/library?entry=' + initial.id}>查看词条 <ArrowUpRight size={14} /></Link>}
    </div>
    <div className="ps-grid">
      <label>词条 ID<input disabled={!!initial} value={entry.id} placeholder="如 cn-vat-rule" onChange={e => update({ id: e.target.value })} /></label>
      <label>税种或主题<input value={entry.taxType} onChange={e => update({ taxType: e.target.value })} /></label>
      <label className="ps-wide">标题<input value={entry.title} onChange={e => update({ title: e.target.value })} /></label>
      {group('tier', '梯队')}{group('jurisdiction', '司法辖区')}
      {group('domain', '领域')}{group('category', '内容性质')}
      <label>所属编章<input value={entry.chapter ?? ''} list="ps-chapters" placeholder="选择已有编章或输入新名称"
        onChange={e => update({ chapter: e.target.value })} /></label>
      <datalist id="ps-chapters">
        {[...new Set(entries.map(e => e.chapter).filter(Boolean))].map(name => <option key={name} value={name} />)}
      </datalist>
      <label>子专题<input value={entry.subChapter ?? ''} placeholder="目录中的专题名称"
        onChange={e => update({ subChapter: e.target.value })} /></label>
      {group('status', '效力状态')}
      <label>发文字号<input value={entry.docNumber} onChange={e => update({ docNumber: e.target.value })} /></label>
      <label>生效日期<input type="date" value={entry.effectiveFrom} onChange={e => update({ effectiveFrom: e.target.value })} /></label>
      <label>到期日期（可留空）<input type="date" value={entry.effectiveTo ?? ''} onChange={e => update({ effectiveTo: e.target.value || null })} /></label>
      {list('englishTerms', '英文术语')}{list('tags', '实务标签')}
      {list('relatedIds', '关联词条 ID')}
      <label>关联计算器<select value={entry.linkedCalculator ?? ''} onChange={e => update({ linkedCalculator: e.target.value || null })}>
        <option value="">无</option>
        {Object.entries(plannerNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label className="ps-wide">摘要<textarea rows={3} value={entry.summary} onChange={e => update({ summary: e.target.value })} /></label>
      <label className="ps-wide">核心规则（每行一条）<textarea rows={5} value={entry.keyRules.join('\n')}
        onChange={e => update({ keyRules: e.target.value.split('\n') })} /></label>
      <label className="ps-wide">细枝末节与实务坑点（每行一条）<textarea rows={5} value={entry.nuancesAndPitfalls.join('\n')}
        onChange={e => update({ nuancesAndPitfalls: e.target.value.split('\n') })} /></label>
      <label className="ps-wide">合规红线（每行一条）<textarea rows={3} value={entry.complianceRedlines?.join('\n') ?? ''}
        onChange={e => update({ complianceRedlines: e.target.value.split('\n') })} /></label>
    </div>
    <details>
      <summary>关联官方来源 · 已选 {entry.sourceIds.length} 项</summary>
      {sources.map(s => <label key={s.id}><input type="checkbox" checked={entry.sourceIds.includes(s.id)}
        onChange={e => update({ sourceIds: e.target.checked ? [...entry.sourceIds, s.id] : entry.sourceIds.filter(id => id !== s.id) })} />
        {s.title}</label>)}
    </details>
    <JournalEditor entry={entry} update={update} />
    {error && <p role="alert">{error}</p>}
    {message && <p role="status" className="ps-good">{message}</p>}
    <div className="ps-formactions">
      <button type="submit" className="btn primary"><Save size={15} />保存到本地</button>
      {draft && <button type="button" className="btn" onClick={discard}>移除本地草稿</button>}
      <a className="btn" rel="noopener noreferrer" target="_blank" href={issueUrl(entry)}>
        生成 GitHub Issue <ArrowUpRight size={15} /></a>
    </div>
    <p className="ps-muted">打开 GitHub 会将词条摘要和依据带入提案模板，需在新窗口自行确认提交。请勿填写个人财务信息。</p>
  </form>
}

export function KnowledgeEditor() {
  const { entries, entryDraftIds, saveEntries } = useData()
  const [params, setParams] = useSearchParams()
  const selected = params.get('new') ? undefined : entries.find(e => e.id === params.get('entry')) ?? entries[0]
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [incoming, setIncoming] = useState<Entry[]>([])
  const [revision, setRevision] = useState(0)
  const fileInput = useRef<HTMLInputElement>(null)
  function onSelect(id: string) {
    setParams(id ? { tab: 'knowledge', entry: id } : { tab: 'knowledge', new: '1' })
  }
  async function readFile(file: File) {
    setError('')
    setIncoming([])
    setMessage('')
    try { setIncoming(parseEntries(await file.text())) }
    catch (err) { setError((err as Error).message) }
  }
  function merge() {
    saveEntries(incoming)
    setRevision(v => v + 1)
    setMessage('已合并 ' + incoming.length + ' 条记录')
    onSelect(incoming[0].id)
    setIncoming([])
  }
  const existing = incoming.filter(e => entries.some(item => item.id === e.id)).length
  return <section className="ps-box">
    <div className="ps-toolbar">
      <button className="btn primary" onClick={() => onSelect('')}><FilePlus2 size={15} />新增词条</button>
      <span className="ps-muted">{entries.length} 条 · {entryDraftIds.size} 条本地草稿</span>
      <div className="ps-actions">
        <input hidden type="file" accept=".json,.md,.markdown" ref={fileInput} aria-label="选择导入文件" onChange={e => {
          const file = e.target.files?.[0]
          if (file) void readFile(file)
          e.target.value = ''
        }} />
        <button className="btn" onClick={() => fileInput.current?.click()}><Upload size={15} />导入</button>
        <button className="btn" onClick={() => downloadFile('taxatlas.json', JSON.stringify({ entries }, null, 2))}>
          <Download size={15} />整库 JSON</button>
        <button className="btn" onClick={() => downloadFile('taxatlas.md', toMarkdown(entries))}>
          <Download size={15} />整库 Markdown</button>
      </div>
    </div>
    <div className="ps-chooser">
      <select aria-label="选择要编辑的词条" value={selected?.id ?? ''} onChange={e => onSelect(e.target.value)}>
        <option value="">新词条</option>
        {entries.map(e => <option key={e.id} value={e.id}>{entryDraftIds.has(e.id) && '✎ '}{e.tier} · {e.title}</option>)}
      </select>
      <p className="ps-muted">支持 JSON 词条、数组、整库文件及含 json 代码块的 Markdown。切换前请保存修改。</p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status" className="ps-good">{message}</p>}
      {!!incoming.length && <div className="ps-formactions">
        <span>将新增 {incoming.length - existing} 条，覆盖 {existing} 条同 ID 词条</span>
        <button className="btn primary" onClick={merge}>确认合并</button>
        <button className="btn" onClick={() => setIncoming([])}>取消</button>
      </div>}
    </div>
    <EntryForm key={selected?.id + '-' + revision} initial={selected} onSelect={onSelect} />
  </section>
}
