import { releaseLabel } from './releaseInfo'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Menu, Moon, Search, Sun, X } from 'lucide-react'
import { Overlay, SearchBox } from './Search'
import { matrices, navigation, plannerNames, wizardTab } from './catalog'
import { discoveryPath, scopeOf, scoped } from './scope'
import Zone from './Zones'
import './zones.css'
import Home from './Home'
import Library from './Library'
import Compare from './Compare'
import { useData } from './data'

const Planners=lazy(()=>import('./Planners'))
const Compliance=lazy(()=>import('./Compliance'))
const Studio=lazy(()=>import('./Studio'))

const headings:Record<string,[string,string]>={
  '/personal':['Personal & Family','个人与家庭'],
  '/business':['Business','企业与经营'],
  '/library':['Encyclopedia','财税百科'],
  '/compare':['Comparative Tables','多国与跨境对比'],
  '/planners':['Tax Planners','税收筹划计算器'],
  '/compliance':['Compliance Radar','合规风险预判'],
  '/studio':['Policy Studio','政策工作台'],
}
const mainSite=<a href="https://zibo-zhou.top" className="backlink"><ArrowLeft size={15}/> zibo-zhou.top</a>
const zoneNavigation = [['/', '首页'], ['/personal', '个人与家庭'], ['/business', '企业与经营'],
  ['/compare', '跨境财税'], ['/library', '知识与法规'], ...navigation.slice(3)]

function App({zonesEnabled=true}:{zonesEnabled?:boolean}){
  const {pathname}=useLocation()
  const [params]=useSearchParams()
  const scope = scopeOf(pathname, params)
  const discovery = ['/', '/personal', '/business', '/library']
  const navUrl = (url: string) => {
    if (!zonesEnabled) return url
    const base = discovery.includes(pathname) && discovery.includes(url) ? discoveryPath(url, params) : url
    return ['/', '/personal', '/business'].includes(url) ? base : scoped(base, scope)
  }
  const heading=headings[pathname]
  const tool=params.get('tool') ?? ''
  const title=pathname==='/planners' && Object.hasOwn(plannerNames, tool) ? plannerNames[tool]
    : pathname==='/compare' ? [...matrices, wizardTab].find(t=>t.id===params.get('tab'))?.name ?? heading[1]
    : heading?.[1]
  const [menu,setMenu]=useState(false)
  const [palette,setPalette]=useState(false)
  const trigger=useRef<HTMLElement|null>(null)
  const openingSlash=useRef(false)
  const menuButton=useRef<HTMLButtonElement>(null)
  useLayoutEffect(()=>{
    if (!palette && trigger.current) {
      trigger.current.focus()
      trigger.current=null
    }
  },[palette])
  const [dark,setDark]=useState(()=>document.documentElement.dataset.theme==='dark')
  const {storageError}=useData()
  useEffect(()=>{
    // Focus moves into the dialog before the opening key is released. Some input
    // methods deliver a separate text event or auto-repeat to that newly focused box.
    const releaseSlash=()=>{openingSlash.current=false}
    const beforeInput=(e:InputEvent)=>{
      if(openingSlash.current && !e.isComposing && e.inputType==='insertText' && e.data==='/' &&
        e.target instanceof HTMLInputElement && e.target.matches('dialog.palette .searchbar input')){
        e.preventDefault()
      }
    }
    const keydown=(e:KeyboardEvent)=>{
      if(openingSlash.current && e.key==='/' && e.repeat && !e.isComposing){
        e.preventDefault()
        return
      }
      releaseSlash()
      if(e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]'))return
      if(e.key==='Escape' && menu){setMenu(false);menuButton.current?.focus()}
      const editing=e.target instanceof HTMLElement && (e.target.matches('input,textarea,select')||e.target.isContentEditable)
      if(editing)return
      if(((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')||(e.key==='/'&&!e.ctrlKey&&!e.altKey&&!e.metaKey)){
        e.preventDefault()
        openingSlash.current=e.key==='/'
        setMenu(false)
        trigger.current=menu ? menuButton.current : document.activeElement as HTMLElement
        setPalette(true)
      }
    }
    window.addEventListener('keydown',keydown)
    window.addEventListener('keyup',releaseSlash)
    window.addEventListener('blur',releaseSlash)
    window.addEventListener('beforeinput',beforeInput,true)
    return ()=>{
      window.removeEventListener('keydown',keydown)
      window.removeEventListener('keyup',releaseSlash)
      window.removeEventListener('blur',releaseSlash)
      window.removeEventListener('beforeinput',beforeInput,true)
    }
  },[menu])
  useEffect(()=>{if(pathname!=='/library')window.scrollTo(0,0)},[pathname])
  useEffect(()=>{
    document.title=title ? title+' · TaxAtlas · 寰宇财税库' : 'TaxAtlas · 寰宇财税库 | 中美税务测算与跨境协定查询'
  },[title])
  function toggle(){
    const theme=dark?'light':'dark'
    document.documentElement.dataset.theme=theme
    try{localStorage.setItem('atlas.theme',theme)}catch{/* Session-only theme. */}
    setDark(!dark)
  }
  return <>
    <header className="masthead">
      <div className="wrap header-row">
        <Link className="brand" to="/" onClick={()=>setMenu(false)}><img src="/art/monogram.svg" width="36" height="36" alt=""/>TaxAtlas<span>寰宇财税库</span></Link>
        <nav aria-label="主导航" className={menu?'nav expanded':'nav'}>
          {(zonesEnabled?zoneNavigation:navigation).map(([url,title])=><NavLink key={url} to={navUrl(url)} onClick={()=>setMenu(false)}>{title}</NavLink>)}
          {mainSite}
        </nav>
        <div className="controls">
          {mainSite}
          <button className="search-btn" title="全站搜索 (Ctrl+K 或 /)" aria-label="全站搜索" onClick={e=>{trigger.current=e.currentTarget;setMenu(false);setPalette(true)}}>
            <Search size={17}/><kbd>{/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K'}</kbd>
          </button>
          <button className="icon-btn" onClick={toggle} title={dark?'切换浅色模式':'切换深色模式'} aria-label={dark?'切换浅色模式':'切换深色模式'}>{dark?<Sun size={19}/>:<Moon size={19}/>}</button>
          <button ref={menuButton} className="icon-btn menu-btn" aria-expanded={menu} aria-label="主菜单" onClick={()=>setMenu(!menu)}>{menu?<X size={21}/>:<Menu size={21}/>}</button>
        </div>
      </div>
    </header>
    <main className={'wrap '+(heading?'page':'home')+(pathname==='/library'?' library-page':'')}>
      {heading&&pathname!=='/personal'&&pathname!=='/business'&&pathname!=='/library'&&pathname!=='/planners'&&<div className="page-title"><div className="eyebrow">{heading[0]}</div><h1>{heading[1]}</h1></div>}
      {storageError&&pathname!=='/studio'&&<p role="alert" className="caution mb-3">{storageError}</p>}
      <Suspense fallback={<div role="status" className="empty">正在加载…</div>}>
        <Routes>
          <Route path="/" element={<Home/>}/>
          <Route path="/personal" element={<Zone scope="personal"/>}/>
          <Route path="/business" element={<Zone scope="business"/>}/>
          <Route path="/library" element={<Library/>}/>
          <Route path="/compare" element={<Compare/>}/>
          <Route path="/planners" element={<Planners/>}/>
          <Route path="/compliance" element={<Compliance/>}/>
          <Route path="/studio" element={<Studio/>}/>
          <Route path="*" element={<div className="empty"><h1>页面未找到</h1><Link to="/" className="btn mt-4">返回概览</Link></div>}/>
        </Routes>
      </Suspense>
    </main>
    <footer className="wrap site-end">
      <span>© TaxAtlas · 寰宇财税库 · {releaseLabel}</span>
      {zonesEnabled && <Link to="/library">知识库</Link>}
      <Link to="/studio?tab=sources">官方来源</Link>
      <Link to="/studio?tab=changelog">更新日志</Link>
      <p>所有数据、法条整理与判断仅供学习研究参考，实务落地必须经执业税务师、注册会计师或税法律师独立判断，绝不可直接作为合规准绳。</p>
    </footer>
    {palette&&<Overlay title="全站搜索" close={()=>setPalette(false)}><SearchBox close={()=>setPalette(false)}/></Overlay>}
  </>
}
export default App
