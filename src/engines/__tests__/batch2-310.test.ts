import { describe, expect, it } from 'vitest'
import { activeRules, baseline, annualSources, sources } from '../../studioModel'
import { assessResidency, type ResidencyInput } from '../crossBorderWizard'
import { directions, withholdingComparison } from '../../treaties'
import { smartDiagnostic } from '../cnSmartDiagnosticEngine'
import { calculateHouseLifecycle } from '../cnHouseLifecycle'
import { housingRental } from '../cnTaxEngine'
import { smartPresets } from '../../planners/smartPresets'
import { isInput } from '../../planners/smartInputValidation'
import { formatSmartReportMarkdown } from '../../planners/smartReport'
import { evidenceCounts } from '../../evidenceCounts'
import { sourceById } from '../../policy'

const cn=baseline.cn
function expire(key:string, end='2025-12-31') {
  const i=cn.expiringPolicies.findIndex(p=>p.id===key)
  return activeRules('cn',{['expiringPolicies.'+i+'.effectiveTo']:end})
}

describe('T-05 · 居民身份与协定上限',()=>{
  const zero:ResidencyInput={chinaDays:0,usDays:0,usPrior:0,usPrior2:0,ukDays:0,chinaDomicile:false,f1Exempt:false,ukArriver:false}
  it.each([
    ['unknown','unknown','pending'],['no','unknown','pending'],['unknown','no','pending'],
    ['yes','no','resident'],['unknown','yes','resident'],['no','no','nonresident'],
  ] as const)('零天 · 公民 %s，绿卡 %s → %s',(usCitizen,greenCard,usStatus)=>{
    expect(assessResidency({...zero,usCitizen,greenCard,closerConnection:true,tieBreaker:true}).usStatus).toBe(usStatus)
  })
  const conflict={...zero,chinaDays:190,usDays:120,usPrior:150,usPrior2:90}
  it('保留 T08 冲突，并单独核对例外',()=>{
    expect(assessResidency(conflict)).toMatchObject({sptDays:185,reviewRequired:true,usStatus:'resident'})
    expect(assessResidency({...conflict,closerConnection:true})).toMatchObject({reviewException:true,usStatus:'pending'})
    expect(assessResidency({...conflict,usDays:183,closerConnection:true}).reviewException).toBe(false)
  })
  it('逐年剔除并对计入日复核 31 天门槛',()=>{
    const student={...conflict,f1Exempt:true}
    expect(assessResidency({...student,excludedDays:[1,2,2]})).toMatchObject({sptDays:183,sptTriggered:true})
    expect(assessResidency({...student,excludedDays:[1,2,3]}).sptTriggered).toBe(false)
    expect(assessResidency({...student,usPrior:360,usPrior2:360,excludedDays:[90,0,0]}).sptTriggered).toBe(false)
    expect(()=>assessResidency({...student,excludedDays:[121,0,0]})).toThrow()
  })
  const flow=directions.find(t=>t.source==='CN' && t.recipient==='US')!
  it('中美股息利息分主体，个人许可费不比较单一税率',()=>{
    const rows=withholdingComparison(flow,'individual',2026).rows
    for (const r of rows.slice(0,2)) expect(r).toMatchObject({statutory:.2,treatyRate:.1,difference:10})
    expect(rows.slice(2).map(r=>[r.statutory,r.treatyRate,r.difference])).toEqual([[null,.1,null],[null,.07,null]])
    const corp=withholdingComparison(flow,'corpUnder10',2026).rows
    for (const r of corp.slice(0,3)) expect(r).toMatchObject({statutory:.1,treatyRate:.1,difference:0})
  })
  it.each(directions)('$source → $recipient 不外推期间',t=>{
    for (const tier of ['individual','corp25Plus'] as const) {
      const result=withholdingComparison(t,tier,2026)
      expect(result.domestic?.authority).toBeTruthy()
      expect(result.conditions?.length).toBeGreaterThanOrEqual(6)
      expect(result.conditions?.every(c=>c.detail && c.url.startsWith('https://'))).toBe(true)
      for (const y of [2025,2027]) expect(withholdingComparison(t,tier,y).rows.every(r=>r.statutory===null && r.treatyRate===null)).toBe(true)
    }
  })
})

describe('T-06 · S2 双基线',()=>{
  const preset=smartPresets[1].input
  const input={...preset,actualEnabled:true,actualSeparateBonus:true,actualChildren:24000,actualElderly:36000,actualHousing:12000}
  it('已报实况不改变未优化参照、现金流或四方案排序',()=>{
    const r=smartDiagnostic(input,cn)
    expect(isInput(input)).toBe(true)
    expect(r.baseline).toMatchObject({tax:35560,net:342040})
    expect(r.optimized).toMatchObject({tax:13880,net:330120})
    expect(r.flow).toMatchObject({taxChange:-21680,netChange:-11920})
    expect(r.actual).toMatchObject({tax:19550,savingVsB:5670,net:358050,cashChangeVsB:-27930})
    expect(r.plans).toEqual(smartDiagnostic(preset,cn).plans)
    const md=formatSmartReportMarkdown(input,r,cn)
    for (const term of ['未优化假设参照 A',"真实当前假设基线 A'",'19,550','5,670','21,680','11,920','13,880']) expect(md).toContain(term)
    for (const item of r.playbook) {
      expect(md).toContain(item.dimensions)
      for (const label of ['当期减税','现金占用','未来领取税','公司留存','一次性成本']) expect(item.dimensions).toContain(label)
    }
  })
  it('允许已知税额为零，领取与缴存分开',()=>{
    const r=smartDiagnostic({...input,actualUseKnownTax:true,actualKnownTax:0,actualPension:12000,spouseAnnuity:8000},cn)
    expect(r.actual).toMatchObject({tax:0,payments:20000,net:357600,savingVsB:-13880})
  })
  it('配偶扣除单独重算，奖金过期自动改合并',()=>{
    expect(smartDiagnostic({...input,spouseChildren:24000},cn).actual?.tax).toBe(17150)
    const r=smartDiagnostic(input,expire('exp-cn-bonus'))
    expect(r.actual?.basis).toContain('已并入')
    expect(r.actual?.tax).toBe(smartDiagnostic({...input,actualSeparateBonus:false},cn).actual?.tax)
  })
})

describe('T-07 · 公司购房四阶段',()=>{
  const home={companyBuyHousePrice:5000000,houseHoldingYears:5,houseAppreciationRate:.2}
  const facts={...home,houseProfitConfirmed:true}
  it('无台账只提供敏感性，主表不把未核税盾当现金',()=>{
    const h=calculateHouseLifecycle(home,.05,cn)
    expect(h.stages.holding.realizedShield).toBeNull()
    expect(h.stressTotal).toBe(h.company.total+62500)
    expect(h.stages.purchase.initialBasis).toBe(5150000)
  })
  it.each([[0,0,0],[100000,100000,0],[100000,50000,12500],[300000,0,62500]])(
    '年利润 %i 可用亏损 %i 约束税盾 %i',(houseAnnualProfit,houseAnnualLossOffset,saving)=>{
      const h=calculateHouseLifecycle({...facts,houseAnnualProfit,houseAnnualLossOffset},.05,cn)
      expect(h.company.realizedShield).toBe(saving)
      expect(h.company.depreciationSaving).toBe(saving)
      expect(h.stressTotal).toBe(h.company.total)
    })
  it('合并主营利润时对全额重算再减去主营自身企税',()=>{
    const run=(n:number,loss=0)=>calculateHouseLifecycle({...facts,houseExitProfit:n,houseExitLossOffset:loss},.05,cn)
    expect(run(1256000).stages.sale).toMatchObject({combined:3000000,cliff:false,cit:87200})
    expect(run(1256001).stages.sale).toMatchObject({combined:3000001,cliff:true,cit:687200.2})
    expect(run(1256001,1).stages.sale.cliff).toBe(false)
  })
  it('与四方案共用分配上限，现金、禁分和解禁独立生效',()=>{
    const run=(houseCapital:number,houseReserves:number)=>calculateHouseLifecycle({...facts,
      houseReduction:true,houseCapital,houseReserves,houseCashLimit:true,houseCash:50000,
      houseLimitDistribution:true,houseDistributable:100000},.05,cn).stages.distribution
    expect(run(0,0)).toMatchObject({restriction:'unknown',distribution:0})
    expect(run(1000000,499999.99)).toMatchObject({restriction:'blocked',distribution:0})
    expect(run(1000000,500000)).toMatchObject({restriction:'released',distribution:50000,dividendTax:10000})
  })
  it('计税基础与账面价值分开，分红受限',()=>{
    const h=calculateHouseLifecycle({...facts,houseCustomDepreciation:true,houseTaxDepreciation:0,
      houseLimitDistribution:true,houseDistributable:100000},.05,cn)
    expect(h.stages.sale).toMatchObject({bookValue:3900000,taxBasis:5150000,taxableGain:494000})
    expect(h.stages.distribution).toMatchObject({distribution:100000,dividendTax:20000})
    expect(h.stages.distribution.retained).toBeGreaterThan(0)
  })
})

describe('T-08 · 自然人出租住房',()=>{
  const rent=(rules=cn,month=1)=>housingRental(6000,1200,rules,month,{halfRelief:true})
  it('房产税减半后同步重算个税',()=>{
    const plain=housingRental(6000,1200,cn)
    expect(plain).toMatchObject({vat:0,propertyTax:240,repairsDeducted:800,repairsCarried:400,iit:396.8,total:636.8})
    expect(rent()).toMatchObject({vat:0,propertyTax:120,iit:406.4,total:526.4,halfApplied:true})
    expect(plain.total-rent().total).toBeCloseTo(110.40,2)
  })
  it('关联政策工作台期限，按月判断',()=>{
    expect(rent(expire('exp-cn-slpe'))).toMatchObject({halfApplied:false,relief:{status:'expired'},total:636.8})
    const partial=expire('exp-cn-slpe','2026-06-30')
    expect(rent(partial,6).total).toBe(526.4)
    expect(rent(partial,7).total).toBe(636.8)
  })
  it.each([[999,false,4001,3200.8],[1000,true,4000,3200],[1001,true,3999,3199]])(
    '转租原租金 %i，按扣除后余额选择分界',(originalRent,flat,afterCosts,taxable)=>{
      expect(housingRental(6000,1200,cn,1,{sublet:true,originalRent,otherPaidTaxes:200,halfRelief:true}))
        .toMatchObject({flat,afterCosts,taxable,halfApplied:false,propertyTax:0})
    })
  it('合计月销售额达起征点时只计算本笔增值税',()=>{
    expect(housingRental(6000,1200,cn,1,{otherSales:94000})).toMatchObject({vat:90,iit:396.8})
    expect(housingRental(6000,1200,cn,1,{otherSales:93999.99}).vat).toBe(0)
  })
  it('禁止重复扣除，余额不足时修缮费结转',()=>{
    expect(housingRental(6000,1200,cn,1,{sublet:true,originalRent:5700})).toMatchObject({repairsCarried:900,iit:0})
    expect(housingRental(6000,1200,cn,1,{originalRent:4000}).total).toBe(636.8)
    expect(()=>housingRental(6000,-1,cn)).toThrow()
  })
})

describe('T-09 · 证据层级',()=>{
  it('直链、内容和未核链接单独动态统计',()=>{
    expect(evidenceCounts(sources)).toEqual({records:94,direct:50,reviewed:61,pending:5})
    expect(evidenceCounts([{linkType:'direct',linkStatus:'opened',contentReviewedAt:null}]))
      .toEqual({records:1,direct:1,reviewed:0,pending:0})
    const ids=[...sources,...annualSources].map(s=>s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it.each(['cn-2016-12','cn-2009-639','cn-2023-12','cn-2026-10','us-wa-deduction-2026','us-wa-tier-notice'])(
    '%s 有正文、条款和核验日期',id=>{
      const s=sourceById(id)
      expect(s).toMatchObject({linkType:'direct',linkStatus:'opened',contentReviewedAt:'2026-12-31',linkCheckedAt:'2026-12-31'})
      expect(s.clause).toBeTruthy()
      if(id.startsWith('us-wa')) expect(new URL(s.url).hostname).toBe('dor.wa.gov')
    })
})
