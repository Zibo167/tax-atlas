import { ArrowRight, CheckCircle2, ChevronRight, Radar, Landmark, BookOpen, Calculator, Globe2, Building2, MapPinned } from 'lucide-react'
import { Link } from 'react-router-dom'
import { daysLeft, useData } from './data'
import { SearchBox } from './Search'

const cards=[
  {label:'财税专业知识库',text:['18 个税种 · 实务细节','会计分录 · 税会差异'],to:'/library',cta:'进入知识库',art:'codex',Icon:BookOpen},
  {label:'税收筹划计算器',text:['中国个人 · 美国投资','浏览器本地测算'],to:'/planners',cta:'开始测算',art:'balance',Icon:Calculator},
]
const topics=[
  {title:'中国税法与会计',hint:'全税种与企业会计准则',Icon:Landmark},
  {title:'美国联邦税法',hint:'资本利得、股息与账户',Icon:Building2},
  {title:'美国重点州税',hint:'加州、纽约州与华盛顿州等',Icon:MapPinned},
  {title:'欧洲与跨境税务',hint:'中欧、美欧协定与跨境投资',Icon:Globe2},
]
export default function Home(){
  const {cn,entries}=useData()
  const policies=[...cn.expiringPolicies].sort((a,b)=>a.effectiveTo.localeCompare(b.effectiveTo))
  const first=policies[0]
  const remaining=daysLeft(first.effectiveTo)
  const vat=entries.find(e=>e.id==='cn-vat-2026-core')
  return <>
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow">TaxAtlas <span>/</span> {cn.taxYear} Edition</div>
        <h1>寰宇财税库</h1>
        <p>查阅中美欧财税法规与会计准则，测算个人税务方案。</p>
        <SearchBox/>
      </div>
      <img src="/art/atlas.svg" className="engraving hero-art" alt="经纬地球仪与古典柱廊版画" fetchPriority="high"/>
    </section>
    <section className="portals grid md:grid-cols-2 gap-5" aria-label="主要入口">
      {cards.map(({label,text,to,art,cta,Icon})=><Link key={to} to={to} className="portal surface">
        <div><h2><Icon size={23}/>{label}</h2>
          <p>{text[0]}<span>{text[1]}</span></p><span className="cta">{cta} <ArrowRight size={17}/></span>
        </div>
        <img src={'/art/'+art+'.svg'} alt="" className="engraving"/>
      </Link>)}
    </section>
    <section className="radar">
      <h2 className="flex items-center gap-2"><Radar size={21}/> 政策时效雷达</h2>
      {vat && <Link to="/compare?tab=vat" className="flex items-center gap-2"><CheckCircle2 size={15}/> {vat.effectiveFrom}《增值税法》{daysLeft(vat.effectiveFrom)>0?'即将施行':'已施行'}</Link>}
      <span className="countdown">{policies.filter(p=>p.effectiveTo===first.effectiveTo).length} 项个税及小微优惠 {first.effectiveTo} 到期 <b>{remaining<0?'已到期':remaining===0?'今日到期':'剩余 '+remaining+' 天'}</b></span>
      <Link to="/studio?tab=expiry" className="cta">查看全部 <ChevronRight size={15}/></Link>
    </section>
    <section className="coverage">
      <div className="section-title"><h2>知识覆盖图谱</h2><span>Coverage</span><i/></div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {topics.map(({title,hint,Icon},i)=><Link key={title} className="surface" to={'/library?tier=T'+(i+1)}>
          <div className={'flex items-center gap-2 T'+(i+1)}><Icon size={19}/><strong>T{i+1}</strong><ArrowRight size={16} className="ml-auto"/></div>
          <h3>{title}</h3><p>{hint}</p>
        </Link>)}
      </div>
    </section>
  </>
}
