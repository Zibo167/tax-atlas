import { evidenceCounts, type Evidence } from './evidenceCounts'
import { annualSources, sources } from './studioModel'

function stats(rows:readonly Evidence[]) {
  const {records,direct,reviewed,pending}=evidenceCounts(rows)
  return records+' 项来源记录 · '+direct+' 原文直链 · '+reviewed+' 登记内容核验 · '+pending+' 链接待核'
}

export default function EvidenceOverview() {
  return <div className="small evidence-overview">
    <strong>主目录 · {stats(sources)}</strong><br/>
    补充依据 · {stats(annualSources)}。各指标可重叠，内容核验仅限所列条款。
  </div>
}
