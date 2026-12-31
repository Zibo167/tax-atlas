import { useState } from 'react'
import { scopeLabels, scopeOf, scoped, type Scope } from './scope'
import { ruleVersion } from './studioModel'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { matrices, wizardTab } from './catalog'
import CrossBorderWizard from './CrossBorderWizard'
import { Rich } from './Search'
import { comparisons, useData } from './data'
import { VatReferences } from './VatReferences'
import { coverage, coverageNote, treatyPairs as treaties } from './treaties'
const countries = [...new Set(treaties.flatMap(t=>t.parties))]
const categories = [...new Set(treaties.map(t=>t.row.corridor))]

function normalizeTreaty(text:string) {
  return text.normalize('NFKC').toLowerCase().replace(/[–—]/g,'-').replaceAll('**','').trim()
}

export default function Compare() {
  const [params]=useSearchParams()
  const scope=scopeOf('/compare',params)
  const tabs = [...matrices,wizardTab]
  const order = scope==='business' ? ['accounting','vat','dta','jurisdiction','wizard'] : ['jurisdiction','wizard','dta','vat','accounting']
  if (scope!=='all') tabs.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id))
  const requested=params.get('tab') ?? tabs[0].id
  const index=Math.max(0,matrices.findIndex(tab=>tab.id===requested))
  const active=requested===wizardTab.id ? wizardTab : matrices[index]
  return <>
    {scope!=='all' && <p className="scope-hint">{scopeLabels[scope]} · 优先展示相关对比，全部主题均可选择</p>}
    <nav className="tab-row compare-tabs" aria-label="对比主题">{tabs.map(t=>
      <Link key={t.id} aria-current={t===active?'page':undefined} to={scoped('?tab='+t.id,scope)}>{t.name}</Link>)}</nav>
    {active===wizardTab ? <><p className="caution scope-hint">个人居民与协定适用范围 · 仅供个人初判，不得直接作为企业税务居民或企业协定结论。</p><CrossBorderWizard/></> : <ComparisonTable key={active.id} index={index} scope={scope}/>}
  </>
}

function ComparisonTable({index,scope}:{index:number; scope:Scope}) {
  const {us,usDraft,cn}=useData()
  const tab=matrices[index]
  const [country,setCountry]=useState('')
  const [category,setCategory]=useState('')
  const [keyword,setKeyword]=useState('')
  const query=normalizeTreaty(keyword)
  const rows:Record<string,string>[]=tab.id==='dta'
    ? treaties.filter(({row,parties,route,personal})=>
      (!country || parties.includes(country)) && (!category || row.corridor===category) &&
      normalizeTreaty([...Object.values(scope==='personal'?personal:row),route].join(' ')).includes(query)
    ).map(t=>({...(scope==='personal'?t.personal:t.row),route:t.route}))
    : [comparisons.jurisdictionMatrix,comparisons.accountingMatrix,[],comparisons.vatLaw2026Diff][index]
  const fields=Object.entries(tab.fields)
  return <>
    {tab.id==='dta' && <p className="scope-hint">{coverage} · {scope==='personal'?'个人适用条件，企业持股与实体测试请切换企业范围。':'表内企业优惠须独立核验持股与实体条件。'}{coverageNote}</p>}
    {tab.id==='dta' && <section className="surface dta-filters" aria-label="筛选双边税收协定">
      <label>国家或地区
        <select value={country} onChange={e=>setCountry(e.target.value)}>
          <option value="">全部地区</option>
          {countries.map(name=><option key={name}>{name}</option>)}
        </select>
      </label>
      <label>协定类别
        <select value={category} onChange={e=>setCategory(e.target.value)}>
          <option value="">全部类别</option>
          {categories.map(name=><option key={name}>{name}</option>)}
        </select>
      </label>
      <label className="dta-query">协定关键词
        <input type="search" placeholder="如 CN–UK、受益所有人、LOB" value={keyword} onChange={e=>setKeyword(e.target.value)}/>
      </label>
      <button className="btn" onClick={()=>{setCountry('');setCategory('');setKeyword('')}}>清除筛选</button>
      <Link className="cta" to={scoped('?tab=wizard#treaty-title',scope)}>双边协定预提税速查 <ArrowRight size={15}/></Link>
    </section>}
    <div className="list-head">
      <span role="status">{rows.length}{tab.id==='dta' && ' / '+treaties.length} 项对比　·　资料更新于 {comparisons.lastUpdated}</span>
      <Link className="cta" to="/studio?tab=sources">官方来源 <ArrowRight size={15}/></Link>
    </div>
    {tab.id==='dta' && usDraft && <p className="small rule-changes">{ruleVersion('us',us,usDraft)}</p>}
    {!rows.length && <p className="surface dta-empty">没有符合条件的协定，请调整关键词或清除筛选。</p>}
    {tab.id==='dta' && <Link to="/planners?tool=us-nra-ucits" className="surface flow">
      <span>美国股票股息</span><ArrowRight size={17}/><strong>基金内部预提 {Number((us.nraInvestment.irelandUcitsInternalWht*100).toFixed(3))}%</strong>
      <ArrowRight size={17}/><span>爱尔兰 UCITS ETF</span><ArrowRight size={17}/><span>非美居民投资者</span>
      <b className="cta">测算税负{usDraft?'（本地草稿）':''} <ArrowRight size={16}/></b>
    </Link>}
    {rows.length>0 && <div className="table-shell" tabIndex={0} role="region" aria-label={tab.name}>
      <table className={'atlas-table matrix '+tab.id} aria-label={tab.name}>
        <thead><tr>{fields.map(([k,v])=><th key={k} scope="col">{v}</th>)}</tr></thead>
        <tbody>{rows.map((row,i)=><tr key={i}>{fields.map(([key],j)=>j===0?
          <th key={key} scope="row">{row.corridor&&<small>{row.corridor}</small>}{row[key]}{row.route && <small>{row.route}</small>}</th>:
          <td key={key}><Rich value={row[key]}/></td>)}</tr>)}</tbody>
      </table>
    </div>}
    {tab.id==='vat' && <p className="small mt-4"><VatReferences rules={cn}/></p>}
    <p className="small mt-4">对比表引用资料库原文。实际适用条件及期限请以当地主管机关公布的法规为准。</p>
  </>
}
