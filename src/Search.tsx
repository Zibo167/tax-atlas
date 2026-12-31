import { Fragment } from 'react'
import { linkLabels, validity } from './policy'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, BookOpen, Calculator, Columns3, Search, ShieldCheck, X } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useData, type Entry } from './data'
import { defaultCnPlanner, plannerNames, popular } from './catalog'
import { entryGroup, excerpt, highlightRanges } from './libraryIndex'
import { discover, filterEntries } from './discovery'
import { useBookmarks } from './useBookmarks'
import { discoveryPath, scopeLabels, scopeOf, scoped, type Scope } from './scope'
import SearchFilters from './SearchFilters'
import ScopeBar from './ScopeBar'

export function Overlay({drawer,close,title,children}:{drawer?:boolean,close:()=>void,title:string,children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLInputElement>('form[role="search"] input')?.focus()
    return ()=>dialog.close()
  },[])
  return <dialog aria-label={title} className={drawer?'drawer':'palette'} ref={ref}
    onKeyDown={e=>{if(e.key==='Escape' && !e.nativeEvent.isComposing){e.preventDefault();close()}}}
    onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
    <div>{children}</div>
  </dialog>
}

export function Rich({value,q=''}:{value:string,q?:string}){
  const chunks = value.split('**')
  const text = chunks.join('')
  const matches = q ? highlightRanges(text, q) : []
  const parts: ReactNode[] = []
  let offset = 0
  for (const [i, chunk] of chunks.entries()) {
    // Match the displayed string first so a search can span a bold boundary.
    const bits: ReactNode[] = []
    const end = offset + chunk.length
    for (const [start, stop] of matches) {
      if (start >= end) break
      if (stop <= offset) continue
      if (start > offset) bits.push(text.slice(offset, start))
      bits.push(<mark key={start}>{text.slice(Math.max(offset, start), Math.min(stop, end))}</mark>)
      offset = Math.min(stop, end)
    }
    bits.push(text.slice(offset, end))
    offset = end
    parts.push(i % 2 ? <strong key={i}>{bits}</strong> : <span key={i}>{bits}</span>)
  }
  return <>{parts}</>
}

export function Badge({e}:{e:Entry}){
  const group=entryGroup(e)
  return <span className={'tag '+group}>{group==='ACC'?'ACC':e.jurisdiction} · {e.tier}</span>
}

function hits(entries:Entry[], query:string, full:boolean, scope:Scope, filters: URLSearchParams) {
  const {guides, knowledge, regulations, tools, tables}=discover(entries,query,scope,filters)
  const moreTools=tools.filter(t=>!guides.some(g=>g.to===t.to))
  const article = (id:string) => discoveryPath('/library',filters,query) + '&entry=' + encodeURIComponent(id)
  const list: {title:string; to:string; Icon:typeof BookOpen; group:string; type:string; entry?:Entry; detail?:string; external?:boolean}[]=[
    ...guides.map(g=>({...g,Icon:g.to.startsWith('/planners')?Calculator:BookOpen,group:'按任务查找',type:'直达'})),
    ...regulations.slice(0,full?12:3).map(s=>({
      title:s.docNumber, detail:s.authority+' · '+validity(s)+' · '+s.title+' '+(s.clause || ''), to:s.url, Icon:BookOpen,
      group:'法规', type:linkLabels[s.linkType],external:true,
    })),
    ...moreTools.slice(0,full?undefined:3).map(t=>({...t,Icon:t.to.startsWith('/compliance')?ShieldCheck:Calculator,group:'工具',type:t.to.startsWith('/compare')?'跨境对比':'本地测算'})),
    ...knowledge.slice(0,full?15:5).map(e=>({title:e.title,to:scoped(article(e.id),scope),Icon:BookOpen,group:'解读',type:e.jurisdiction,entry:e})),
    ...tables.slice(0,full?10:3).map(e=>({
      title:e.rateTable.caption, to:scoped(article(e.id)+'#rates',scope), Icon:Columns3, group:'速查', type:e.jurisdiction,
    })),
  ]
  return {list,count:guides.length + knowledge.length + regulations.length + moreTools.length + tables.length}
}

export function SearchBox({close}:{close?:()=>void}){
  const [params,setParams]=useSearchParams()
  const {pathname}=useLocation()
  const initial = ['/','/personal','/business','/library'].includes(pathname) ? params : new URLSearchParams()
  const [overlayParams,setOverlayParams]=useState(()=>new URLSearchParams(initial))
  const filters = close ? overlayParams : params
  const [overlayScope,setOverlayScope]=useState(()=>scopeOf(pathname,params))
  const scope = close ? overlayScope : scopeOf(pathname,params)
  const value = filters.get('q') || ''
  const [active,setActive]=useState(-1)
  const [expanded,setExpanded]=useState(false)
  const [focus,setFocus]=useState(!!value)
  const {entries}=useData()
  const navigate=useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const saved=useBookmarks(entries)
  const {list:visible,count}=value.trim() ? hits(filterEntries(entries,filters,saved.ids),value,!!close,scope,filters) : {list:[],count:0}
  const url=scoped(discoveryPath('/library',filters,value),scope)
  const isOpen=!!close || (focus && !!value.trim())
  useEffect(()=>{results.current?.querySelector('[data-active=true]')?.scrollIntoView?.({block:'nearest'})},[active])
  function change(next: URLSearchParams) {
    setActive(-1)
    if (close) setOverlayParams(next)
    else setParams(next,{replace:true})
    setFocus(true)
  }
  function search(s:string) {
    const next = new URLSearchParams(filters)
    if (s) next.set('q',s)
    else next.delete('q')
    change(next)
  }
  function switchTo(next:Scope) {
    setActive(-1)
    if (close) setOverlayScope(next)
    else navigate(discoveryPath(next==='all'?'/':'/'+next,filters,value))
  }
  function applyFilters(changes: Record<string,string>) {
    const next=new URLSearchParams(filters)
    for (const [key,v] of Object.entries(changes)) {
      if (v) next.set(key,v)
      else next.delete(key)
    }
    next.delete('mode')
    change(next)
  }
  return <div className="search-shell" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false)}}>
    <div className="scope-row">
      <ScopeBar scope={scope} change={switchTo}/>
      <button aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'收起':'筛选'} {expanded?'−':'+'}</button>
    </div>
    {expanded && <div className="filters"><SearchFilters params={filters} change={applyFilters}/></div>}
    <SearchFilters params={filters} change={applyFilters} chips/>
    <div className="suggestions">
    <form className="searchbar" role="search" onSubmit={e=>{e.preventDefault();const hit=visible[active]
      if(hit?.external) window.open(hit.to,'_blank','noopener,noreferrer')
      else navigate(hit?.to ?? url)
      close?.()}}>
      <Search size={21}/><input ref={input} value={value} onChange={e=>search(e.target.value)} aria-label="全站搜索"
        placeholder="搜索法规、英文术语或发文字号" onFocus={()=>setFocus(true)}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing) return
          if(e.key==='Escape'&&!close){input.current?.blur();setActive(-1)}
          if(visible.length && isOpen && (e.key==='ArrowDown'||e.key==='ArrowUp')){
            e.preventDefault()
            setActive((active+visible.length+(e.key==='ArrowDown'?1:-1))%visible.length)
          }
        }}/>
      {value && <button type="button" className="icon-btn" onClick={()=>{search('');input.current?.focus()}} aria-label="清空"><X size={17}/></button>}
      {close?<button type="button" onClick={close}><kbd>Esc</kbd></button>:
        <button className="search-go" aria-label="搜索"><ArrowRight size={21}/></button>}
    </form>
    {(!close || !value) && pathname==='/' && <div className="trending">
      {!close && <div className="flex items-center gap-[inherit]">
        <Link className="cta" to={'/planners?tool='+defaultCnPlanner}><Calculator size={15}/>{plannerNames[defaultCnPlanner]}</Link>
        <Link to="/planners?tool=us-equity-comp">股权激励</Link>
        <Link to="/compare?tab=wizard">跨境速判</Link>
      </div>}
      <div className="flex flex-wrap items-center gap-[inherit]">
        <span>热门检索</span>{popular.map(s=>
          <Link key={s} onClick={close} to={scoped(discoveryPath('/library',filters,s),scope)}>{s}</Link>)}
      </div>
    </div>}
    {isOpen && !!value.trim() && <div className="results" ref={results}>
      {visible.map((hit,index)=>{
        const { title,to,Icon,type } = hit
        const preview = hit.detail || (hit.entry && excerpt(hit.entry, value, 'global'))
        const content = <>
          <Icon size={16} className="shrink-0"/>
          <span className="min-w-0">
            <span className="block"><Rich value={title} q={value}/></span>
            {preview && <small className={hit.external?'search-detail':'block truncate mt-1'}><Rich value={preview} q={value}/></small>}
          </span>
          <small>{type}</small>
        </>
        return <Fragment key={to+index}>
          {visible[index-1]?.group!==hit.group && <h3 className="search-group">{hit.group}</h3>}
          {hit.group==='速查' ? <button type="button" className="table-result" data-active={index===active}
            onClick={()=>{navigate(to);close?.()}}>{content}</button> :
            <Link to={to} target={hit.external?'_blank':undefined} rel={hit.external?'noreferrer':undefined}
              onClick={close} data-active={index===active}>{content}</Link>}
        </Fragment>
      })}
      {!count && <div className="empty" role="status">
        <p>{scopeLabels[scope]} · 没有找到相关结果，试试更短的关键词</p>
        <button className="btn" onClick={()=>switchTo('all')}>扩大到全站</button>
        <button className="btn" onClick={()=>change(new URLSearchParams({q:value}))}>清除筛选</button>
      </div>}
      {count>0 && <Link className="all-results" to={url} onClick={close}>查看全部 {count} 条结果 <ArrowRight size={15}/></Link>}
    </div>}
    </div>
  </div>
}
