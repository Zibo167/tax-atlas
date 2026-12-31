import EvidenceOverview from './EvidenceOverview'
import { radarPolicies, draftLabel } from './engines/ruleResolver'
import { releaseInfo, releaseLabel } from './releaseInfo'
import { ArrowRight, CheckCircle2, ChevronRight, Radar, Landmark, BookOpen, Calculator, Globe2, Building2, BookOpenText, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { defaultCnPlanner, plannerNames } from './catalog'
import { daysLeft, useData } from './data'
import { buildAudienceCatalog, countCatalog, type CatalogKind } from './audienceCatalog'
import { Entrances } from './Zones'
import { chinaTaxHint, libraryModules, moduleId } from './libraryModules'
import { SearchBox } from './Search'

export default function Home(){
  const {cn,entries}=useData()
  const catalog=buildAudienceCatalog(entries)
  const count=(kind:CatalogKind)=>countCatalog(catalog.filter(i=>i.kind===kind)).unique
  const cards=[
    {label:'财税专业知识库',text:[`${count('entries')} 篇词条 · ${count('tables')} 张速查表`,`${count('sources')} 条官方来源`],to:'/library',cta:'进入知识库',art:'codex',Icon:BookOpen},
    {label:'税收筹划计算器',text:[`${count('tools')} 个计算器 · 本地测算`,releaseInfo.tools],to:'/planners?tool='+defaultCnPlanner,cta:'开始'+plannerNames[defaultCnPlanner],art:'balance',Icon:Calculator},
    {label:'合规风险预判',text:[`${count('profiles')} 类身份 · 15 个地区`,'仅供参考，实务须专业复核'],to:'/compliance',cta:'开始合规自查',art:'shield',Icon:ShieldCheck},
  ]
  const topics={
    T1:{hint:chinaTaxHint(entries),Icon:Landmark},
    ACC:{hint:'企业会计准则、分录与纳税调整',Icon:BookOpenText},
    US:{hint:releaseInfo.us,Icon:Building2},
    T4:{hint:releaseInfo.europe,Icon:Globe2},
  }
  const policies=[...radarPolicies(cn)].sort((a,b)=>a.effectiveTo.localeCompare(b.effectiveTo))
  const first=policies[0]
  const remaining=daysLeft(first.effectiveTo)
  const vat=entries.find(e=>e.id==='cn-vat-2026-core')
  return <>
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow">TaxAtlas <span>/</span> {cn.taxYear} Edition</div>
        <h1>寰宇财税库</h1>
        <p>查个人与企业财税规则，比较税负与现金流</p>
        <SearchBox/>
      </div>
      <img src="/art/atlas.svg" className="engraving hero-art" alt="经纬地球仪与古典柱廊版画" fetchPriority="high"/>
    </section>
    <Entrances/>
    <p className="small">{releaseLabel} · 计算器预设为示例数据</p>
    <EvidenceOverview/>
    <section className="portals grid md:grid-cols-3 gap-5" aria-label="主要入口">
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
      <span className="countdown">{cn.simulationMode === 'assume_extension' && draftLabel + ' · '}{policies.filter(p=>p.effectiveTo===first.effectiveTo).length} 项个税及小微优惠 {first.effectiveTo} 到期 <b>{remaining<0?'已到期':remaining===0?'今日到期':'剩余 '+remaining+' 天'}</b></span>
      <Link to="/studio?tab=expiry" className="cta">查看全部 <ChevronRight size={15}/></Link>
    </section>
    <section className="coverage">
      <div className="section-title"><h2>知识覆盖图谱</h2><span>Coverage</span><i/></div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {libraryModules.map(({id,tier,title})=>{
          const {hint,Icon}=topics[id]
          const count=entries.filter(e=>moduleId(e)===id).length
          return <Link key={id} className="surface" to={'/library?group='+id}>
            <div className={'flex items-center gap-2 '+(id==='US'?'T2':id)}>
              <Icon size={19}/><strong>{tier} · {count} 篇</strong><ArrowRight size={16} className="ml-auto"/>
            </div>
            <h3>{title}</h3><p>{hint}</p>
          </Link>
        })}
      </div>
    </section>
  </>
}
