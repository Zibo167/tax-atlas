import { ruleVersion } from './studioModel'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { matrices, wizardTab } from './catalog'
import CrossBorderWizard from './CrossBorderWizard'
import { Rich } from './Search'
import { comparisons, useData } from './data'
import { VatReferences } from './VatReferences'

export default function Compare() {
  const [params]=useSearchParams()
  const requested=params.get('tab')
  const index=Math.max(0,matrices.findIndex(tab=>tab.id===requested))
  const active=requested===wizardTab.id ? wizardTab : matrices[index]
  return <>
    <nav className="tab-row compare-tabs" aria-label="对比主题">{[...matrices,wizardTab].map(t=>
      <Link key={t.id} aria-current={t===active?'page':undefined} to={'?tab='+t.id}>{t.name}</Link>)}</nav>
    {active===wizardTab ? <CrossBorderWizard/> : <ComparisonTable index={index}/>}
  </>
}

function ComparisonTable({index}:{index:number}) {
  const {us,usDraft,cn}=useData()
  const tab=matrices[index]
  const rows:Record<string,string>[]=[comparisons.jurisdictionMatrix,comparisons.accountingMatrix,comparisons.dtaMatrix,comparisons.vatLaw2026Diff][index]
  const fields=Object.entries(tab.fields)
  return <>
    <div className="list-head"><span>{rows.length} 项对比　·　资料更新于 {comparisons.lastUpdated}</span>
      <Link className="cta" to="/studio?tab=sources">官方来源 <ArrowRight size={15}/></Link>
    </div>
    {tab.id==='dta' && usDraft && <p className="small rule-changes">{ruleVersion('us',us,usDraft)}</p>}
    {tab.id==='dta' && <Link to="/planners?tool=us-nra-ucits" className="surface flow">
      <span>美国股票股息</span><ArrowRight size={17}/><strong>基金内部预提 {Number((us.nraInvestment.irelandUcitsInternalWht*100).toFixed(3))}%</strong>
      <ArrowRight size={17}/><span>爱尔兰 UCITS ETF</span><ArrowRight size={17}/><span>非美居民投资者</span>
      <b className="cta">测算税负{usDraft?'（本地草稿）':''} <ArrowRight size={16}/></b>
    </Link>}
    <div key={tab.id} className="table-shell" tabIndex={0} role="region" aria-label={tab.name}>
      <table className={'atlas-table matrix '+tab.id} aria-label={tab.name}>
        <thead><tr>{fields.map(([k,v])=><th key={k} scope="col">{v}</th>)}</tr></thead>
        <tbody>{rows.map((row,i)=><tr key={i}>{fields.map(([key],j)=>j===0?
          <th key={key} scope="row">{row.corridor&&<small>{row.corridor}</small>}{row[key]}</th>:
          <td key={key}><Rich value={row[key]}/></td>)}</tr>)}</tbody>
      </table>
    </div>
    {tab.id==='vat' && <p className="small mt-4"><VatReferences rules={cn}/></p>}
    <p className="small mt-4">对比表引用资料库原文。实际适用条件及期限请以当地主管机关公布的法规为准。</p>
  </>
}
