import { distributionCeiling, distributionRestriction } from './distribution'
import type { CnRules } from '../data'
import { ownerPolicy, ownerRules, reviewedFor } from '../ownerPolicy'
import { cnRule } from './ruleResolver'
import { annualTaxFen, corporateRate } from './cnTaxEngine'
import { applyRate, divide, scaled, yuan } from './fen'

export const codes = ['A','B','C','D'] as const
export type PlanCode = typeof codes[number]
export const planNames = {A:'现状', B:'调整薪酬', C:'工资加分红', D:'部分留存'}
export const expenses = ['cost','staff','other'] as const
export const costLabels = {cost:'经营成本', staff:'员工薪酬及相关支出', other:'其他经营费用'}
export const inclusion = {none:'不含', full:'全额已含', part:'部分计入', unknown:'未确认'}

export const ownerExample = {
  year:'2026', region:'示例地区（虚构）', share:'100', form:'single', territory:'mainland', profits:'current',
  industry:'eligible', people:'26', assets:'8600000', adjustment:'0', job:'yes', verified:'yes',
  external:'0', deductions:'24000', revenue:'5000000', cost:'3000000', staff:'800000', other:'200000',
  costW:'none',costE:'none',staffW:'none',staffE:'none',otherW:'none',otherE:'none',
  costWPart:'',costEPart:'',staffWPart:'',staffEPart:'',otherWPart:'',otherEPart:'',
  wageA:'300000', wageB:'360000', payment:'annual',
  unitA:'62000', unitB:'68500', personalA:'31500', personalB:'35200',
  unitBaseA:'',unitBaseB:'',personalBaseA:'',personalBaseB:'',
  unitRateA:'',unitRateB:'',personalRateA:'',personalRateB:'',
  dividendA:'0', dividendC:'240000', dividendD:'120000',
  opening:'160000', cashAdjustment:'-35000', capital:'1000000', reserve:'100000', loss:'0',
  reduction:'none', discretionaryReserve:'0',
  extraA:'0',extraB:'0',extraC:'0',extraD:'0',
  limitA:'none',limitB:'none',limitC:'none',limitD:'none',capA:'',capB:'',capC:'',capD:'',
}
export type OwnerInput = typeof ownerExample
export type Field = keyof OwnerInput
export type Errors = Partial<Record<Field,string>>
export function isOwnerInput(value: unknown): value is OwnerInput {
  if (!value || typeof value !== 'object') return false
  return Object.keys(value).length === Object.keys(ownerExample).length &&
    Object.keys(ownerExample).every(k => Object.hasOwn(value,k) && typeof Reflect.get(value,k) === 'string' &&
      Reflect.get(value,k).length <= (k==='region'?60:32))
}

// Only upgrade a complete pre-3.0.1 draft. Never infer a missing answer on a new draft.
export function migrateOwnerInput(value:unknown) {
  if (value && typeof value==='object' && !('reduction' in value) && !('discretionaryReserve' in value)) {
    return {...value,reduction:'unknown',discretionaryReserve:''}
  }
  return value
}

export const reductionChoices={none:'无此情形', applies:'适用（曾按第 225 条减资补亏）', unknown:'待核实'}
const reviewImpact: Record<string,string> = {
  profit:'补亏、公积金与分配限制待复核 · 影响不得分配额 L 和分配上限',
  cit:'企业所得税税基与标准税率待复核 · 影响企业所得税 T 与税后利润 N',
  small:'小型微利企业优惠期间待复核 · 影响企业所得税 T 与税后利润 N',
  cost:'工资和单位缴费扣除待复核 · 影响企业所得税 T',
  pay:'薪酬合理性待复核 · 影响企业所得税 T',
  salary:'综合所得税率待复核 · 影响工资个税 S',
  personal:'个人缴费扣除待复核 · 影响工资个税 S',
  dividend:'股息税率待复核 · 影响分红个税与个人实收',
  withholding:'股息扣缴依据待复核 · 影响分红个税与个人实收',
  social:'社保缴费依据待复核 · 影响企业所得税 T 与工资个税 S',
  fund:'公积金缴存依据待复核 · 影响企业所得税 T 与工资个税 S',
  fundOld:'公积金缴存依据待复核 · 影响企业所得税 T 与工资个税 S',
}

export interface OwnerTaxes {
  company: (taxable: bigint, small: boolean) => bigint
  salary: (gross: bigint, insurance: bigint) => bigint
  dividend: (gross: bigint) => bigint
}
interface Options { taxes?: OwnerTaxes; directory?: typeof ownerRules }

const positive = (n:bigint) => n > 0n ? n : 0n
const min = (a:bigint,b:bigint) => a < b ? a : b
export function reserveRequired(afterTax:bigint, loss:bigint, capital:bigint, accumulated:bigint) {
  // Model the election to stop at 50%. The actual resolution can reserve more.
  const room = positive(applyRate(capital,ownerPolicy.reserveThreshold) - accumulated)
  return min(room,applyRate(positive(afterTax - loss),ownerPolicy.reserveRate))
}

function actualTaxes(rules:CnRules, external:bigint, deductions:bigint):OwnerTaxes {
  const netBase = () => external - deductions - yuan(rules.comprehensiveIncome.basicDeductionAnnual)
  return {
    company: (taxable,small) => applyRate(taxable,corporateRate(rules,small)),
    salary: (w,i) => annualTaxFen(netBase() + w - i,rules) - annualTaxFen(netBase(),rules),
    dividend: gross => applyRate(gross,rules.smallLowProfitEnterprise.dividendIitRate),
  }
}

export function calculateOwner(input: OwnerInput, rules:CnRules, options:Options = {}) {
  const errors: Errors = {}
  const problems: string[] = []
  function read(key:Field, signed=false, places=2):bigint {
    const amount = scaled(String(input[key] ?? ''),places)
    if (amount === null) errors[key] = places === 2 ? '请填写有效数值，最多两位小数' : '请填写有效数值，最多四位小数'
    else if (!signed && amount < 0n) errors[key] = '不能为负数'
    return amount ?? 0n // Invalid fields abort the entire projection below.
  }
  function optional(key:Field,signed=false) {
    return input[key]?.trim() ? read(key,signed) : null
  }
  const share = read('share',false,4)
  if (!errors.share && (share <= 0n || share > 1_000_000n)) errors.share = '持股比例须大于 0% 且不超过 100%'
  if (!/^\d{4}$/.test(input.year)) errors.year = '请填写四位所属年度'
  if (Object.keys(errors).length) return {status:'invalid',errors} as const
  if (share !== 1_000_000n || input.form !== 'single' || input.territory !== 'mainland' || input.profits !== 'current') {
    return {status:'outside',errors} as const
  }
  const revenue=read('revenue'), external=read('external'), deductions=read('deductions')
  const adjustment=optional('adjustment',true), people=optional('people'), assets=optional('assets')
  const opening=optional('opening'), cashAdjustment=optional('cashAdjustment',true)
  const capital=optional('capital'), reserve=optional('reserve'), loss=optional('loss')
  const discretionary=optional('discretionaryReserve')
  if (!Object.hasOwn(reductionChoices,input.reduction)) errors.reduction='请核实特殊减资情况'
  if (capital === 0n) errors.capital='注册资本必须大于零'
  const wages={A:read('wageA'),B:read('wageB')}
  const dividends={A:read('dividendA'),C:read('dividendC'),D:read('dividendD')}
  if (!errors.dividendD && !errors.dividendC && dividends.D > dividends.C) errors.dividendD='D 拟分红不得高于 C'
  function contribution(side:'unit'|'personal', code:'A'|'B') {
    if (input.payment === 'annual') return optional(`${side}${code}`)
    const base=optional(`${side}Base${code}`)
    const key=`${side}Rate${code}` as const
    const rate=input[key]?.trim() ? read(key,false,4) : null
    if (rate !== null && rate > 1_000_000n) errors[key]='比例不得超过 100%'
    return base === null || rate === null ? null : divide(base * rate,1_000_000n)
  }
  const unit={A:contribution('unit','A'), B:contribution('unit','B')}
  const individual={A:contribution('personal','A'), B:contribution('personal','B')}
  for (const code of ['A','B'] as const) {
    const key:Field=input.payment==='annual'?`personal${code}`:`personalBase${code}`
    if ((individual[code] ?? 0n)>wages[code]) errors[key]='个人缴费不能高于该方案年薪'
  }
  let sumW=0n, sumE=0n
  function included(row:typeof expenses[number], type:'W'|'E') {
    const field=`${row}${type}` as const
    const mode=input[field]
    const base=type==='W'?wages.A:unit.A
    if (mode==='none') return 0n
    if (mode!=='full' && mode!=='part') {
      errors[field]='请先核对费用包含口径'
      return 0n
    }
    if (base===null) errors[field]='请补充基准单位缴费后核对'
    const part=`${field}Part` as const
    const n=mode==='full'?base ?? 0n:read(part)
    if (mode==='part' && n===0n && !errors[part]) errors[part]='部分计入请填正数'
    if (type==='W') sumW+=n
    else sumE+=n
    if (base!==null && (type==='W'?sumW:sumE)>base) errors[mode==='part'?part:field]='跨行内含合计超过对应基准值'
    return n
  }
  const rows=expenses.map(key=>{
    const amount=read(key),w= included(key,'W'),e=included(key,'E')
    if (w+e>amount) errors[key]='工资与单位缴费内含额合计超过所属费用行'
    return {key,amount,w,e,fixed:amount-w-e}
  })
  const k=rows.reduce((sum,r)=>sum+r.fixed,0n)
  const base=revenue-k
  const restrictions=codes.map(code=>{
    const state=input[`limit${code}`]
    const cap=state==='amount'?optional(`cap${code}`):null
    return {code,extra:optional(`extra${code}`),cap,unknown:state!=='none' && cap===null}
  })
  if (Object.keys(errors).length) return {status:'invalid',errors} as const

  function checked(key:string) {
    const ok=reviewedFor(input.year,key,options.directory) && rules.taxYear===ownerPolicy.taxYear
    if (!ok && !problems.includes(reviewImpact[key])) problems.push(reviewImpact[key])
    return ok
  }
  const available = Object.fromEntries(ownerPolicy.rules.map(r=>[r.key,checked(r.key)]))
  const local = !!input.region?.trim() && input.verified==='yes'
  const payroll=local && input.job==='yes' && available.social && available.fund && available.fundOld
  if (!local) problems.push('参保缴存地区、分期基数、比例及限额待复核')
  if (input.job!=='yes') problems.push('实际任职、薪酬合理性及扣缴待复核')
  const qualified = people!==null && assets!==null && ['eligible','excluded'].includes(input.industry)
  if (!qualified) problems.push('行业、全年平均人数或资产总额待补充')
  if (adjustment===null) problems.push('纳税调整净额待补充')
  const rates=rules.smallLowProfitEnterprise
  const period=cnRule(rules,'exp-cn-slpe',input.year).applicable
  if (!period && available.small) problems.push(reviewImpact.small)
  // Studio also permits experimental overrides. Never round a changed boundary
  // into a different tax bracket or let unusable numeric parameters crash a form.
  const validAmount=(n:number)=>scaled(String(n))!==null
  const validRate=(n:number)=>n>=0 && n<=1 && scaled(String(n),10)!==null
  const {brackets,basicDeductionAnnual}=rules.comprehensiveIncome
  const salaryParams=validAmount(basicDeductionAnnual) && brackets.length>0 && brackets.at(-1)?.max===null &&
    brackets.every(row=>(row.max===null || validAmount(row.max)) && validAmount(row.quickDeduction) && validRate(row.rate))
  const citParams=validAmount(rates.taxableIncomeCap) && validRate(rates.standardCitRate) && validRate(rates.effectiveCitRate)
  const dividendParams=validRate(rates.dividendIitRate)
  if (!salaryParams || !citParams || !dividendParams) problems.push('自定义金额或比例精度待复核，请核对工作台参数')
  const fiscal=citParams && payroll && available.cit && available.cost && available.pay && available.small && period && qualified
  const salaryOK=salaryParams && payroll && available.salary && available.personal
  const dividendOK=dividendParams && available.dividend && available.withholding
  const taxes=options.taxes ?? actualTaxes(rules,external,deductions)
  const plans=restrictions.map(({code,extra,cap,unknown})=>{
    const pay=code==='A'?'A':'B'
    const w=wages[pay],e=unit[pay],i=individual[pay],g=dividends[code==='B'?'A':code]
    const issues:string[]=[]
    if (e===null || i===null) issues.push('单位或个人缴费待补充')
    const profit=e===null?null:base-w-e
    const taxable=profit===null || adjustment===null ? null : positive(profit+adjustment)
    const small=taxable!==null && fiscal ? input.industry==='eligible' &&
      people!==null && assets!==null && people<=BigInt(ownerPolicy.employeeCap)*100n && assets<=yuan(ownerPolicy.assetCapYuan) &&
      taxable<=yuan(rates.taxableIncomeCap) : null
    const t=small===null || taxable===null?null:taxes.company(taxable,small)
    const s=salaryOK && i!==null?taxes.salary(w,i):null
    const n=profit===null || t===null?null:profit-t
    const f=n===null || opening===null || cashAdjustment===null?null:opening+n+cashAdjustment
    if (opening===null || cashAdjustment===null) issues.push('期初现金或净调整 J 待补充')
    if (loss===null || capital===null || reserve===null || extra===null) issues.push('不得分配金额 L 待补充')
    if (unknown) issues.push('其他上限 H 待补充')
    const appropriation=available.profit && n!==null && loss!==null && capital!==null && reserve!==null
      ? reserveRequired(n,loss,capital,reserve) : null
    const l=appropriation===null || loss===null || extra===null?null:loss+appropriation+extra
    const distributable=n===null || l===null?null:positive(n-l)
    // Article 210 determines the statutory appropriation. Article 225 tests both reserves
    // after that appropriation. Compare integer fen without rounding half a fen down.
    const reserves=reserve===null || appropriation===null || discretionary===null ? null : reserve+appropriation+discretionary
    const restriction=distributionRestriction(input.reduction,capital,reserves)
    if (restriction==='blocked') issues.push('公司法第 225 条减资补亏后禁分限制尚未解除')
    if (restriction==='unknown') issues.push('第 225 条限制待核实，请核对减资记录、注册资本及两项公积金')
    const ceiling=distributionCeiling(restriction,distributable,f,cap,unknown)
    const limits:string[]=[]
    if (distributable!==null && g>distributable) limits.push('本年可分配利润')
    if (f!==null && g>positive(f)) limits.push('分红前现金')
    if (cap!==null && g>cap) limits.push('其他上限 H')
    if (limits.length) issues.push('拟分红超限 · '+limits.join('、')+'不足，未执行')
    if (restriction==='blocked' && g>0n) limits.push('第 225 条禁分')
    const gap=f===null?null:positive(-f)
    if (gap) issues.push('分红前已有现金缺口')
    const executed=ceiling!==null && g<=ceiling ? g : null
    const dt=executed===null || !dividendOK?null:taxes.dividend(executed)
    const salaryNet=s===null || i===null?null:w-i-s
    const received=executed===null || dt===null || salaryNet===null?null:salaryNet+executed-dt
    const retained=n===null || executed===null?null:n-executed
    const cash=f===null || executed===null?null:f-executed
    const total=t===null || s===null || dt===null?null:t+s+dt
    const burden=base>0n && total!==null?divide(total*10000n,base):null
    const feasible=!problems.length && !issues.length && total!==null && received!==null && cash!==null
    return {code,w,e,i,g,payroll:rows[1].fixed+w,profit,taxable,small,t,s,n,f,appropriation,l,cap,
      reserves,restriction,distributable,ceiling,limits,executed,dt,gap,salaryNet,received,retained,cash,total,burden,issues,feasible}
  })
  const ranking=plans.filter(p=>p.feasible).sort((a,b)=>a.received===b.received?0:a.received!>b.received!?-1:1).map(p=>p.code)
  return {status:'ready',errors,plans,ranking,problems,base,k,rows,sumW,sumE,opening,cashAdjustment,adjustment} as const
}

export type OwnerResult = ReturnType<typeof calculateOwner>
export type OwnerProjection = Extract<OwnerResult,{status:'ready'}>
export type OwnerPlan = OwnerProjection['plans'][number]
