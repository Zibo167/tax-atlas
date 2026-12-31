import { markdownText, redact, safeCell } from '../safeData'
import { reductionChoices, costLabels, inclusion, planNames, type OwnerInput, type OwnerPlan, type OwnerProjection } from '../engines/cnOwnerCompanyEngine'
import { decimal } from '../engines/fen'
import { ownerRules, ownerPolicy, reviewedFor } from '../ownerPolicy'
import { linkLabels, validity } from '../policy'
import { releaseLabel } from '../releaseInfo'
import { cnRule, draftLabel } from '../engines/ruleResolver'
import { ruleVersion, type CnRules } from '../studioModel'

export const ownerSlot = 'owner-' + ownerPolicy.version
export const money = (amount:bigint) => (amount < 0n ? '−' : '') + '¥' + decimal(amount < 0n ? -amount : amount,true)
const rows = [
  ['企业经营','payroll','员工固定部分 + 股东年薪'],['企业经营','w','股东税前年薪 W'],
  ['企业经营','e','单位缴费 E'],['企业经营','profit','税前利润'],['企业经营','taxable','应纳税所得额'],
  ['企业经营','t','企业所得税 T'],['企业经营','n','税后利润 N'],
  ['分配约束','appropriation','提取法定公积金'],['分配约束','l','不得分配金额 L'],
  ['分配约束','distributable','利润可分配额'],['分配约束','cap','其他上限 H'],['分配约束','f','分红前现金 F'],
  ['分配约束','ceiling','本次分配上限'],['分配约束','g','拟分配毛额 G'],['分配约束','executed','可执行毛分红'],
  ['股东个人','i','个人缴费 I'],['股东个人','s','工资增量个税 S'],['股东个人','salaryNet','工资净额'],
  ['股东个人','dt','分红代扣个税'],['股东个人','received','个人税后实收'],
  ['企业结余','retained','本年税后利润留存'],['企业结余','cash','企业期末现金'],['企业结余','gap','现金缺口'],
  ['可比所得税','total','三项所得税合计'],['可比所得税','burden','可比所得税负担率'],
] as const

export function ownerReport(input:OwnerInput, result:OwnerProjection, rules:CnRules, draft:boolean, cashFirst=false) {
  const {plans,problems}=result
  const ranking=cashFirst ? plans.filter(p=>p.feasible)
    .sort((a,b)=>a.cash===b.cash?0:a.cash!>b.cash!?-1:1).map(p=>p.code) : result.ranking
  const wait=problems.some(s=>s.includes('待复核'))?'待复核':'待补充'
  const comparison=rows.map(([group,key,label])=>({
    group,key,label,cells:plans.map(p=>{
      const value=p[key],base=plans[0][key]
      let display:string
      if (key==='burden' && result.base<=0n) display='不适用'
      else if (key==='cap' && input[`limit${p.code}`]==='none') display='明确不限'
      else if (value===null) {
        const blocked=['executed','received','retained','cash','dt','total','burden'].includes(key)
        display=p.limits.length && blocked?'不可执行':p.restriction==='unknown' && (blocked||key==='ceiling')?'待核实':wait
      }
      else display=key==='burden'?decimal(value)+'%':money(value)
      const diff=base===null || value===null?null:value-base
      const delta=p.code==='A'?'基准':diff===null?'较 A —':'较 A '+(diff>0n?'+':'')+
        (key==='burden'?decimal(diff)+' 个百分点':money(diff))
      return {display,delta}
    }),
  }))
  const rates=rules.smallLowProfitEnterprise
  const conditions=[
    input.year+' 年 · 人民币元 · '+(redact(input.region.trim())||'地区待补充')+' · 中国大陆单一居民自然人持股 100% 的有限公司，仅分配本年新增利润',
    '不含增值税营业收入 '+input.revenue+' · 薪酬前利润 R − K '+money(result.base)+' · 公共费用 K '+money(result.k),
    ...result.rows.map(({key,amount,w,e,fixed})=>costLabels[key]+' '+money(amount)+' · 工资'+
      inclusion[input[`${key}W`] as keyof typeof inclusion]+' '+money(w)+' · 单位缴费'+
      inclusion[input[`${key}E`] as keyof typeof inclusion]+' '+money(e)+' · 扣回后 '+money(fixed)),
    '行业 '+(input.industry==='eligible'?'非限制和禁止':input.industry==='excluded'?'限制或禁止':'待补充')+
      ' · 年平均人数 '+(input.people||'待补充')+' · 资产总额 '+(input.assets||'待补充')+' · 纳税调整 '+(input.adjustment||'待补充'),
    '外部综合所得收入额 '+input.external+' · 其他扣除 '+input.deductions+' · 薪酬真实性 '+(input.job==='yes'?'按已核实假设':'待复核'),
    '期初可用现金 '+(input.opening||'待补充')+' · 净调整 J '+(input.cashAdjustment||'待补充')+
      ' · 需补亏损 '+(input.loss||'待补充')+' · 注册资本 '+(input.capital||'待补充')+' · 累计法定公积金（本年提取前） '+(input.reserve||'待补充'),
    '公司法第 225 条特殊减资补亏 · '+reductionChoices[input.reduction as keyof typeof reductionChoices]+
      ' · 任意公积金累计额 '+(input.discretionaryReserve||'待补充')+' · 解除门槛为注册资本的 50%',
    '其他不得分配金额 · '+plans.map(p=>p.code+' '+(input[`extra${p.code}`]||'待补充')).join(' / '),
  ]
  const eligibility = cnRule(rules, 'exp-cn-slpe', input.year)
  const parameters=[
    '小微政策 · ' + eligibility.reason + ' 官方截止 ' + eligibility.officialTo + ' · ' + eligibility.sourceIds.join('、'),
    releaseLabel,
    ownerPolicy.version+' · '+ruleVersion('cn',rules,draft),
    (draft?'工作台当前参数':'站内计算参数')+' · 标准企业税率 '+rates.standardCitRate*100+'% · 小微参数税率 '+rates.effectiveCitRate*100+
      '% · 所得上限 '+rates.taxableIncomeCap+' · 分红税率 '+rates.dividendIitRate*100+'% · 年减除 '+rules.comprehensiveIncome.basicDeductionAnnual,
    '地区缴费 · 用户'+(input.payment==='annual'?'填报全年金额':'按核实的年折算基数与有效比例估算')+
      ' · '+(input.verified==='yes' && input.region.trim()?'按合规实缴假设':'待复核')+'，无全国统一费率。',
    ...(input.payment==='annual'?[]:(['A','B'] as const).map(c=>c+' 单位基数 '+(input[`unitBase${c}`]||'待补充')+
      ' × '+(input[`unitRate${c}`]||'待补充')+'% · 个人基数 '+(input[`personalBase${c}`]||'待补充')+' × '+(input[`personalRate${c}`]||'待补充')+'%')),
  ]
  const notes=[
    ...(input.region.includes('示例')?['虚构示例地区与缴费假设，仅作演示。']:[]),
    ...(draft?['含本地自定义参数，数值仅供情景模拟，不代表法定标准。']:[]),
    ...problems,
    '企业所得税基按税前利润加纳税调整，负数归零。小微还需行业合规、全年平均人数不超过 300 人、资产不超过 5000 万元。',
    '工资增量个税按相同外部收入和扣除下，含本公司工资及个人缴费与不含两者的年度税额之差计算。与月度预扣可能不同。',
    '先弥补亏损，再按余额的 10% 提取法定公积金。模型选择提至注册资本 50% 即停，跨线年度具体提取额须核对决议，超出部分填入其他不得分配额。',
    '特殊减资补亏时不得向股东分配或免除出资、股款义务。减资后合并核对累计法定公积金（含本年提取）与任意公积金。新提任意公积另列入其他不得分配额。',
    '利润可分配额、其他上限、分红前可用现金三者取低。毛分红含代扣个税，公司只扣一次。留存不计入个人实收，延后分红不代表永久节税。',
    '可比所得税负担率 = 三项所得税 ÷ (R − K)。不含增值税、附加税费及社保公积金。负现金单列缺口，零分红不消除资金风险。',
    '请核对真实任职、实际支付、依法扣缴、公司分配决议及地方缴费上下限。税务亏损结转另计入纳税调整，不与会计补亏混用。',
  ]
  const basis=ownerRules.map(rule=>{
    const s=rule.references[0]
    return {id:rule.id,source:s, label:rule.use+' · '+rule.subject+' · '+(reviewedFor(input.year,rule.key)?'已核所列条款':'本年待复核'),
      detail:s ? [s.title,s.authority,s.docNumber,s.clause,validity(s),
        linkLabels[s.linkType],'链接检查 '+s.linkCheckedAt,'内容核验 '+s.contentReviewedAt].join(' · ') : '来源缺失，待复核',
      exclusions:rule.exclusions}
  })
  const outcome=(p:OwnerPlan)=>[p.small===null?wait:p.small?'小型微利':'标准税率',...p.issues,
    ...(p.restriction==='released'?['第 225 条禁分阈值已达，但仍须核实股东会决议等其余分配条件']:[]),
    ...(p.restriction!=='none' && p.reserves!==null?['公积金合计 '+money(p.reserves)]:[]),
    p.feasible?'可比较':'暂停排序'].join(' · ')
  const states=plans.map(outcome)
  const criterion=cashFirst?'企业期末现金':'个人税后实收'
  const order=(rules.simulationMode === 'assume_extension' ? draftLabel + ' · ' : '') + (ranking.length?'可行方案按'+criterion+'排序 · '+ranking.join(' → '):'暂无可排序方案 · 排序依据为'+criterion)
  const title='老板与企业综合税负模拟器'
  const md=markdownText
  const markdown=['# '+title,'','## 用户输入假设',...conditions.map(l=>'- '+md(l)),'','## 站内与地区测算参数',
    ...parameters.map(l=>'- '+md(l)),'','## 四方案对照',order,'',...plans.map((p,i)=>'- '+p.code+' '+planNames[p.code]+' · '+states[i]),
    '','| 项目 | A 现状 | B 调整薪酬 | C 工资加分红 | D 部分留存 |','|---|---:|---:|---:|---:|',
    ...comparison.map(r=>'| '+r.label+' | '+r.cells.map(c=>safeCell(c.display+'（'+c.delta+'）')).join(' | ')+' |'),
    '','## 口径与限制',...notes.map(l=>'- '+l),'','## 官方政策依据',
    ...basis.map(b=>'- '+b.id+' · '+b.label+' · '+b.detail+' · '+b.exclusions+' '+(b.source?.url||''))].join('\n')
  return {title,conditions,parameters,states,order,notes,basis,comparison,markdown}
}
