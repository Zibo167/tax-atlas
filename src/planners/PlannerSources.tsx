import { Link } from 'react-router-dom'
import { toolSources } from '../audienceReferences'
import { linkLabels, sourceById, validity } from '../policy'
import links from '../../data/planner-links.json'

const supplements:Record<string,string[][]> = links

export function Citation({id}:{id:string}) {
  const s=sourceById(id)
  return <a className="underline" target="_blank" rel="noreferrer" href={s.url}>{s.docNumber}</a>
}

export default function PlannerSources({tool,year=2026}:{tool:string;year?:number}) {
  const ids:string[]=toolSources[tool as keyof typeof toolSources].map(id =>
    year===2027 && id==='us-irs-2026' ? 'us-irs-2027' : id)
  if (tool==='us-accounts-sim' && year===2027) ids.push('us-irs-2027-retirement','us-irs-2027-hsa')
  if (tool==='cn-smart-diagnostic') ids.push('cn-hainan-2025-guidance')
  if (tool==='us-invest-tax') ids.push('us-wa-2028')
  if (ids.includes('us-wa-dor') || tool==='us-accounts-sim' || tool==='us-loss-harvest')
    ids.push('us-wa-deduction-2026','us-wa-tier-notice')
  if (tool==='cn-property-invest')
    ids.push('cn-2009-639','cn-repairs-089','cn-rent-deduction','cn-rental-2008-24','cn-rental-2016-43','cn-2023-12')
  return <section className="surface planner-references">
    <h3>计算依据与适用期</h3>
    {[...new Set(ids)].map(id=>{
      const s=sourceById(id)
      return <article key={id}>
        <div><Citation id={id}/> · {linkLabels[s.linkType]} · {s.clause || '条款待核'}</div>
        <p>{s.title} · {validity(s)}</p>
        <p>{s.auditNote}</p>
        {supplements[id]?.filter(row=>!row[3] || row[3]===tool).map(([title,detail,url])=><p key={url}>
          <a className="underline" href={url} target="_blank" rel="noreferrer">{title}</a> · 官方正文 · {detail}
        </p>)}
        <small>链接检查 {s.linkCheckedAt} · 内容核验 {s.contentReviewedAt||'待复核'} · </small>
        <Link className="cta" to={'/studio?tab=sources&source='+id}>工作台记录 →</Link>
      </article>
    })}
  </section>
}
