import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, BookOpen, Calculator, Columns3, Search, X } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useData, type Entry, comparisons } from './data'
import { matrices, plannerNames, popular } from './catalog'
import { entryGroup, searchLibrary } from './libraryIndex'

export function Overlay({drawer,close,title,children}:{drawer?:boolean,close:()=>void,title:string,children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog aria-label={title} className={drawer?'drawer':'palette'} ref={ref}
    onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
    <div>{children}</div>
  </dialog>
}

export function Rich({value,q=''}:{value:string,q?:string}){
  const words=q.trim().split(/\s+/).filter(Boolean).map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))
  const re=words.length?new RegExp('('+words.join('|')+')','ig'):null
  return <>{value.split('**').map((chunk,i)=>{
    const bits=re?chunk.split(re).map((s,j)=>j%2?<mark key={j}>{s}</mark>:s):chunk
    return i%2?<strong key={i}>{bits}</strong>:<span key={i}>{bits}</span>
  })}</>
}

export function Badge({e}:{e:Entry}){
  const group=entryGroup(e)
  return <span className={'tag '+group}>{group==='ACC'?'ACC':e.jurisdiction} · {e.tier}</span>
}

function hits(entries:Entry[],query:string) {
  const q=query.trim().toLowerCase()
  const knowledge=searchLibrary(entries,q)
  const tools=Object.entries(plannerNames).filter(([id,name])=>(id+name).toLowerCase().includes(q))
  const rows=[comparisons.jurisdictionMatrix,comparisons.accountingMatrix,comparisons.dtaMatrix,comparisons.vatLaw2026Diff]
  const tables=matrices.filter((tab,i)=>(tab.name+tab.id+JSON.stringify(rows[i])).toLowerCase().includes(q))
  const list=[
    ...tools.map(([id,name])=>({title:name,to:'/planners?tool='+id,Icon:Calculator,type:'税收筹划'})),
    ...knowledge.map(e=>({title:e.title,to:'/library?entry='+encodeURIComponent(e.id)+'&q='+encodeURIComponent(query),Icon:BookOpen,type:e.jurisdiction})),
    ...tables.map(tab=>({title:tab.name,to:'/compare?tab='+tab.id,Icon:Columns3,type:'跨境对比'})),
  ]
  return {list,count:knowledge.length}
}

export function SearchBox({close}:{close?:()=>void}){
  const [value,setValue]=useState('')
  const [active,setActive]=useState(-1)
  const [focus,setFocus]=useState(false)
  const {entries}=useData()
  const navigate=useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const {list,count}=hits(entries,value)
  const visible=close?list:list.slice(0,5)
  const url='/library?q='+encodeURIComponent(value.trim())
  const isOpen=!!close || (focus && !!value.trim())
  useEffect(()=>{results.current?.querySelector('[data-active=true]')?.scrollIntoView({block:'nearest'})},[active])
  const search=(s:string)=>{setActive(-1);setValue(s);setFocus(true)}
  return <div className="search-shell" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false)}}>
    <form className="searchbar" role="search" onSubmit={e=>{e.preventDefault();navigate(visible[active]?.to ?? url);close?.()}}>
      <Search size={21}/><input ref={input} autoFocus={!!close} value={value} onChange={e=>search(e.target.value)} aria-label="全站搜索"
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
    {(!close || !value) && <div className="trending"><span>热门检索</span>{popular.map(s=>
      <Link key={s} onClick={close} to={'/library?q='+encodeURIComponent(s)}>{s}</Link>)}</div>}
    {isOpen && <div className="results" ref={results}>
      {visible.map(({title,to,Icon,type},index)=><Link to={to} key={to} onClick={close} data-active={index===active}>
        <Icon size={16}/><span className="truncate"><Rich value={title} q={value}/></span><small>{type}</small>
      </Link>)}
      {!list.length && <p className="empty">没有找到相关结果，试试更短的关键词</p>}
      {count>0 && <Link className="all-results" to={url} onClick={close}>查看全部 {count} 条知识库结果 <ArrowRight size={15}/></Link>}
    </div>}
  </div>
}
