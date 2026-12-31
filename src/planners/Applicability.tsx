import { toolSources } from '../audienceReferences'
import { sourceById } from '../policy'

const scopes:Record<keyof typeof toolSources,[string,string,string]>={
  'cn-smart-diagnostic':['个人及家庭','个税、企税、经营附加','企业全量汇缴'],
  'cn-salary-bonus':['居民雇员','工资及奖金个税','单位缴费'],
  'cn-couple':['双收入夫妻','综合所得个税','其他分类所得'],
  'cn-owner-company':['居民全资股东','企税、工资及分红个税','增值税及附加'],
  'cn-entity-switch':['独立经营者','个税、企税、经营增值税及附加','代开税费、社保及公积金'],
  'cn-side-income':['居民兼职人员','综合所得个税','代开税费'],
  'cn-property-invest':['个人投资与出租','按分项计个税、增值税或房产税','属地核定差异'],
  'us-invest-tax':['美国税务居民','联邦、州及 NIIT','完整报税抵免'],
  'us-loss-harvest':['美国应税账户','资本利得及 NIIT','完整跨年申报'],
  'us-accounts-sim':['美国储蓄投资者','所得税、利得税及 NIIT','实际未来税率'],
  'us-nra-ucits':['美国非居民投资者','预提及遗产税情景','居住国最终税额'],
  'us-equity-comp':['美国股权激励雇员','联邦所得税、AMT 等','完整州税申报'],
}
export default function Applicability({tool,year,period,draft,paused,simulation}:{
  tool:string;year:number;period?:string;draft:boolean;paused:boolean;simulation:boolean
}) {
  const key=tool as keyof typeof scopes
  const [subject,taxes,excluded]=scopes[key]
  const us=tool.startsWith('us-')
  const changed=!!period && period!==String(year)
  const years=changed ? (tool==='cn-entity-switch'?year+' / 增值税 '+period:period) : String(year)
  const pending=toolSources[key].some(id=>{
    const source=sourceById(year===2027 && id==='us-irs-2026'?'us-irs-2027':id)
    return !source.contentReviewedAt || source.linkStatus!=='opened'
  })
  const grade=paused?'待复核 · 暂停':us && year===2027?'联邦分项核验 · 州税待核':
    changed?'跨期需复核':pending?'部分来源待核':'所列条款已核'
  const evidence=(simulation?'延续假设 · ':draft?'本地草稿 · ':'')+grade
  const items=[['适用对象',subject],['适用税年',years],['计入税种',taxes],['未计事项',excluded],['来源可靠等级',evidence]]
  return <dl className="planner-scope" aria-label="计算适用范围" aria-live="polite">
    {items.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>
}
