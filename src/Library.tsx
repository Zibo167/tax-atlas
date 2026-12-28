import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, Calculator, ChevronRight, ExternalLink, ListFilter, RotateCcw, Search, X } from 'lucide-react'
import { sources, useData, type Entry } from './data'
import { entryGroup, excerpt, groups, searchLibrary } from './libraryIndex'
import { Badge, Overlay, Rich } from './Search'
import { plannerNames } from './catalog'

function Article({e,q,open,close}:{e:Entry,q:string,open:(id:string)=>void,close:()=>void}) {
  const {entries,entryDraftIds,cn}=useData()
  const toolParams:Record<string,string>={
    'cn-iit-foreign-ftc':'&section=ftc','cn-property-tax':'&section=rental',
    'us-state-wa':'&state=WA','us-state-ny-nyc':'&state=NYC','us-state-fl-tx':'&state=FL',
  }
  const text=(s:string)=><Rich value={s} q={q}/>
  const related=e.relatedIds.map(id=>entries.find(a=>a.id===id) ??
    (id==='cn-vat-timing-diff'?entries.find(a=>a.id==='cn-acc-cas14-revenue'):undefined))
  return <Overlay title={e.title} drawer close={close}>
    <div className="drawer-bar flex items-center gap-3"><Badge e={e}/>{e.category}
      {entryDraftIds.has(e.id)&&<span className="tag caution">本地草稿</span>}
      <button className="icon-btn ml-auto" aria-label="关闭词条" onClick={close}><X size={20}/></button>
    </div>
    <article className="entry">
      <h2>{text(e.title)}</h2>
      <p className="small">{text(e.englishTerms.join(' · '))}</p>
      <div className="meta">
        <code>{text(e.docNumber)}</code>
        <div>{e.status}　{e.effectiveFrom} 生效 {e.effectiveTo && ' / '+e.effectiveTo+' 到期'}</div>
      </div>
      <p className="summary">{text(e.summary)}</p>
      {e.id==='cn-vat-2026-core' && <p className="pitfall mt-4">
        <strong>2026 年起征点提示</strong>下文沿用资料库原文。按
        <a className="underline" href={cn.smallScaleVat.vatLawUrl} target="_blank" rel="noreferrer">《增值税法》第二十三条</a>，
        达到起征点即全额计税。按次纳税起征点也有更新，请对照
        <a className="underline" href={cn.smallScaleVat.transitionUrl} target="_blank" rel="noreferrer">财政部、税务总局衔接公告</a>第一条。
      </p>}
      <h3>核心规则</h3>
      <ul>{e.keyRules.map((s,i)=><li key={i}>{text(s)}</li>)}</ul>
      {!!e.nuancesAndPitfalls.length && <><h3>细枝末节与实务坑点</h3>
        {e.nuancesAndPitfalls.map((s,i)=>{
          const label=s.match(/^【([^】]+)】/)
          return <section className="pitfall" key={i}>{label && <strong>{text(label[1])}</strong>}{text(s.slice(label?.[0].length??0))}</section>
        })}</>}
      {!!e.journalEntries?.length && <><h3>标准会计分录</h3>
        {e.journalEntries.map((j,i)=><section key={i} className="journal">
          <h4>{text(j.scenario)}</h4>{j.lines.map((l,k)=>
            <div key={k} className={l.side==='贷'?'credit':''}><b>{l.side}</b><code>{text(l.account)}</code><span>{text(l.amount)}</span></div>)}
        </section>)}</>}
      {!!e.taxBookDiffs?.length && <><h3>税会差异</h3><div className="table-shell"><table className="atlas-table">
        <thead><tr><th>事项</th><th>会计口径</th><th>税法口径</th><th>差异与调整</th></tr></thead>
        <tbody>{e.taxBookDiffs.map((d,i)=><tr key={i}><th>{text(d.item)}</th><td>{text(d.accounting)}</td><td>{text(d.tax)}</td>
          <td><strong>{text(d.diffType)}</strong><br/>{text(d.adjustment)}</td></tr>)}</tbody>
      </table></div></>}
      {!!e.sourceIds.length && <><h3>官方来源</h3>{sources.filter(s=>e.sourceIds.includes(s.id)).map(s=>
        <a key={s.id} className="source-link" href={s.url} target="_blank" rel="noopener noreferrer">
          <span>{text(s.title)}<small>{text(s.authority+' · '+s.docNumber)}</small></span><ExternalLink size={16}/>
        </a>)}</>}
      {related.some(Boolean)&&<><h3>相关词条</h3>
        {related.map(r=>r&&<button className="source-link" key={r.id} onClick={()=>open(r.id)}>{r.title}<ChevronRight size={17}/></button>)}</>}
      <div className="flex flex-wrap gap-3 mt-7">
        {e.linkedCalculator && Object.hasOwn(plannerNames,e.linkedCalculator) && <Link to={'/planners?tool='+e.linkedCalculator+(toolParams[e.id]??'')} className="btn primary"><Calculator size={16}/>{plannerNames[e.linkedCalculator]} <ArrowRight size={16}/></Link>}
        <Link className="btn" to={'/studio?tab=knowledge&entry='+e.id}>编辑或纠错 <ArrowUpRight size={15}/></Link>
      </div>
    </article>
  </Overlay>
}

export default function Library(){
  const [params,setParams]=useSearchParams()
  const { entries,entryDraftIds }=useData()
  const value=(key:string)=>params.get(key)??''
  const q=value('q')
  const selected=entries.find(e=>e.id===value('entry'))
  const update=(key:string,val:string,replace=true)=>{
    const next=new URLSearchParams(params)
    if(val)next.set(key,val)
    else next.delete(key)
    setParams(next,{replace})
  }
  const facets=[
    {key:'group',title:'司法辖区',items:Object.keys(groups),matches:(e:Entry,v:string)=>entryGroup(e)===v},
    {key:'category',title:'内容性质',items:[...new Set(entries.map(e=>e.category))],matches:(e:Entry,v:string)=>e.category===v || (v==='税会差异'&&!!e.taxBookDiffs?.length) || (v==='会计分录'&&!!e.journalEntries?.length)},
    {key:'status',title:'效力状态',items:[...new Set(entries.map(e=>e.status))],matches:(e:Entry,v:string)=>e.status===v},
    {key:'tag',title:'实务标签',items:['高频考点','实务盲区','稽查红线'],matches:(e:Entry,v:string)=>e.tags.includes(v)},
  ]
  const filtered=searchLibrary(entries,q).filter(e=>
    (!value('tier')||e.tier===value('tier')) && facets.every(f=>!value(f.key)||f.matches(e,value(f.key))))
  function select(key:string,id:string){
    const next=new URLSearchParams(params)
    if(key==='group')next.delete('tier')
    if(id) next.set(key,id)
    else next.delete(key)
    setParams(next,{replace:true})
  }
  return <>
    <div className="library-search searchbar">
      <Search size={20}/><input value={q} onChange={e=>update('q',e.target.value)} placeholder="搜索中文、英文术语或发文字号" aria-label="搜索知识库"/>
      {q&&<button className="icon-btn" onClick={()=>update('q','')} aria-label="清空搜索"><X size={17}/></button>}
    </div>
    <div className="library-body">
      <aside className="facets">
        <div className="flex items-center justify-between">
          <h2><ListFilter size={17}/>筛选条件</h2><button className="reset" onClick={()=>setParams({})}><RotateCcw size={14}/>重置</button>
        </div>
        {facets.map(f=><fieldset key={f.key}><legend>{f.title}</legend>
          <select aria-label={f.title} value={value(f.key)} onChange={e=>select(f.key,e.target.value)}>
            <option value="">全部</option>
            {f.items.map(id=><option key={id} value={id}>{f.key==='group'?(id==='ACC'?'T1':id)+' '+groups[id]:id}</option>)}
          </select>
          <div>{['',...f.items].map(id=><button key={id} aria-pressed={id===value(f.key)&&!(f.key==='group'&&value('tier'))}
            onClick={()=>select(f.key,id)}>{!id?'全部':f.key==='group'?(id==='ACC'?'T1':id)+' '+groups[id]:id}</button>)}</div>
        </fieldset>)}
      </aside>
      <section>
        <div className="list-head">
          <span>共 <strong>{filtered.length}</strong> 条知识条目</span>
          {value('tier')&&<button className="tag" onClick={()=>update('tier','')}>{value('tier')} 全部专题 <X size={13}/></button>}
        </div>
        {!filtered.length && <div className="surface empty"><p>没有匹配的词条，请调整关键词或筛选条件。</p><button className="btn mt-4" onClick={()=>setParams({})}>查看全部词条</button></div>}
        {filtered.map(e=><button className="surface entry-card" key={e.id} onClick={()=>update('entry',e.id,false)}>
          <div className="flex items-center flex-wrap gap-2"><Badge e={e}/><span>{e.category}</span>
            <span className={e.status.includes('到期')?'caution':''}>· {e.status}</span>
            {entryDraftIds.has(e.id)&&<span className="tag caution">本地草稿</span>}<ArrowRight size={17} className="ml-auto"/>
          </div>
          <h3><Rich value={e.title} q={q}/></h3>
          <p className="line-clamp-2"><Rich value={excerpt(e,q)} q={q}/></p>
          <code><Rich value={e.docNumber} q={q}/></code>
        </button>)}
      </section>
    </div>
    {selected && <Article key={selected.id} e={selected} q={q} close={()=>update('entry','')} open={id=>update('entry',id,false)}/>}
  </>
}
