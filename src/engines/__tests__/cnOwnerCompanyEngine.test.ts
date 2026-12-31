import { describe,expect,it } from 'vitest'
import { migrateOwnerInput, calculateOwner, ownerExample, reserveRequired, type OwnerInput, type OwnerTaxes } from '../cnOwnerCompanyEngine'
import { annualTax } from '../cnTaxEngine'
import { scaled, yuan } from '../fen'
import { ownerRules } from '../../ownerPolicy'
import { baseline } from '../../studioModel'

const rules=baseline.cn
const fixture:OwnerInput={
  ...ownerExample,unitA:'50000',personalA:'30000',wageB:'400000',unitB:'60000',personalB:'40000',
  dividendC:'300000',dividendD:'150000',opening:'100000',cashAdjustment:'-50000',reserve:'500000',
  extraA:'85000',extraB:'85000',extraC:'85000',extraD:'85000',
  limitA:'amount',limitB:'amount',limitC:'amount',limitD:'amount',
  capA:'700000',capB:'700000',capC:'700000',capD:'700000',
}
const taxes:OwnerTaxes={
  company:taxable=>taxable/10n,
  salary:w=>w===30000000n?2000000n:3600000n,
  dividend:g=>g*15n/100n,
}
function run(input:OwnerInput, options:Parameters<typeof calculateOwner>[2]={}) {
  const result=calculateOwner(input,rules,options)
  if (result.status!=='ready') throw Error(JSON.stringify(result.errors))
  return result
}
const stub=(patch:Partial<OwnerInput>={})=>run({...fixture,...patch},{taxes})
const real=(patch:Partial<OwnerInput>={})=>run({...ownerExample,...patch})

describe('13-owner · independent reconciliation fixtures',()=>{
  it('O01 deducts full and partial embedded costs once across all three rows',()=>{
    const original=stub()
    const included=stub({staff:'1150000',staffW:'full',staffE:'full'})
    const split=stub({staff:'1050000',cost:'3100000',costW:'part',costWPart:'100000',staffW:'part',staffWPart:'200000',staffE:'full'})
    for(const result of [original,included,split]) {
      expect(result.k).toBe(400000000n)
      expect(result.plans[0].profit).toBe(65000000n)
      expect(result.plans).toEqual(original.plans)
    }
    expect(included.sumW).toBe(30000000n)
    expect(included.sumE).toBe(5000000n)
  })
  it.each([
    [0,300000,50000,30000,65000,20000,0,0,250000,585000,635000],
    [1,400000,60000,40000,54000,36000,0,0,324000,486000,536000],
    [2,400000,60000,40000,54000,36000,300000,45000,579000,186000,236000],
    [3,400000,60000,40000,54000,36000,150000,22500,451500,336000,386000],
  ])('O02 balances every amount in row %i',(idx,...expected)=>{
    const p=stub().plans[idx]
    expect([p.w,p.e,p.i,p.t,p.s,p.g,p.dt,p.received,p.retained,p.cash]).toEqual(expected.map(n=>BigInt(n)*100n))
    expect([p.l,p.cap,p.executed,p.cash,p.retained]).toEqual([8500000n,70000000n,p.g,p.f!-p.g,p.n!-p.g])
    expect(p.total).toBe(p.t!+p.s!+p.dt!)
    expect(p.feasible).toBe(true)
  })
  it('O03 accepts 401000.00, rejects the next fen and never replaces G',()=>{
    const exact=stub({dividendC:'401000.00'}).plans[2]
    expect(exact).toMatchObject({ceiling:40100000n,executed:40100000n,cash:13500000n,feasible:true})
    const over=stub({dividendC:'401000.01'})
    expect(over.plans[2]).toMatchObject({g:40100001n,ceiling:40100000n,executed:null,received:null,dt:null,limits:['本年可分配利润']})
    expect(over.ranking).not.toContain('C')
  })
  it('O04 keeps profit but caps distribution at 86000 with a cash adjustment',()=>{
    expect(stub({cashAdjustment:'-500000'}).plans[2]).toMatchObject({
      n:48600000n,f:8600000n,ceiling:8600000n,g:30000000n,limits:['分红前现金'],received:null,feasible:false,
    })
    expect(stub({capC:'100000'}).plans[2].limits).toEqual(['其他上限 H'])
  })
  it('O05 keeps a loss and cash deficit without reporting a ratio',()=>{
    const result=stub({revenue:'4000000'})
    expect(result.base).toBe(0n)
    expect(result.plans[0]).toMatchObject({t:0n,profit:-35000000n,retained:-35000000n,cash:-30000000n,gap:30000000n})
    for(const p of result.plans) expect(p).toMatchObject({ceiling:0n,burden:null,t:0n})
  })
  it('O06 suspends dependent figures only and restores without mutation',()=>{
    const before=stub()
    const missing=run(fixture,{taxes,directory:ownerRules.filter(r=>r.key!=='dividend')})
    expect(missing.plans[2]).toMatchObject({t:5400000n,s:3600000n,dt:null,received:null,total:null,retained:18600000n})
    expect(missing.ranking).toEqual([])
    const stale=ownerRules.map(r=>r.key==='cit'?{...r,references:r.references.map(s=>({...s,linkType:'pending'}))}:r)
    expect(run(fixture,{taxes,directory:stale}).plans[2]).toMatchObject({t:null,n:null,received:null,ceiling:null})
    expect(stub()).toEqual(before)
  })
})

describe('2026 official parameters and eligibility',()=>{
  it('applies the full cliff at one fen above the income threshold and checks all four conditions',()=>{
    const exact={revenue:'3000000',cost:'0',staff:'0',other:'0',unitA:'0',wageA:'0',personalA:'0',people:'300',assets:'50000000'}
    expect(real(exact).plans[0]).toMatchObject({small:true,t:15000000n})
    for(const patch of [{adjustment:'0.01'},{assets:'50000000.01'},{people:'300.01'},{industry:'excluded'}]){
      expect(real({...exact,...patch}).plans[0]).toMatchObject({small:false,t:75000000n})
    }
    expect(real({...exact,adjustment:'1'}).plans[0].t).toBe(75000025n)
    expect(real({...exact,people:''}).plans[0].t).toBeNull()
  })
  it('uses incremental annual IIT and withholds 20% without subtracting twice',()=>{
    const {plans}=real({external:'250000',deductions:'20000',dividendC:'200000.03'})
    const c=plans[2]
    expect(c.s).toBe(yuan(annualTax(170000+360000-35200,rules)-annualTax(170000,rules)))
    expect(c.dt).toBe(4000001n)
    expect(c.received).toBe(c.w-c.i!-c.s!+16000002n)
    expect(c.cash).toBe(c.f!-20000003n)
    expect(c.retained).toBe(c.n!-20000003n)
    expect(plans[0].dt).toBe(0n)
    expect(plans[0].received).toBe(plans[0].salaryNet)
  })
  it('covers losses first, then takes 10% until the modeled 50% threshold',()=>{
    expect(reserveRequired(100000n,20000n,200000n,0n)).toBe(8000n)
    expect(reserveRequired(100000n,20000n,200000n,99999n)).toBe(1n)
    expect(reserveRequired(100000n,20000n,200000n,100000n)).toBe(0n)
    expect(reserveRequired(100000n,110000n,200000n,0n)).toBe(0n)
    expect(real({loss:'10000'}).plans[0]).toMatchObject({n:60610000n,appropriation:5961000n,l:6961000n})
  })
  it.each([{opening:''},{cashAdjustment:''},{limitC:'unknown'},{limitC:'amount',capC:''},{loss:''},{extraC:''}])('never infers missing constraints %j',patch=>{
    const c=real(patch).plans[2]
    expect(c.ceiling).toBeNull()
    expect(c.received).toBeNull()
    expect(c.issues.join('')).toContain('待补充')
  })
  it('uses explicit annual bases, preserves per-plan amounts and blocks unreviewed locality',()=>{
    const form={payment:'base',unitBaseA:'300000',unitRateA:'21.01',personalBaseA:'220000',personalRateA:'11.11'}
    expect(real(form).plans[0]).toMatchObject({e:6303000n,i:2444200n})
    expect(real({verified:'unknown'}).plans[0]).toMatchObject({t:null,s:null,received:null})
    expect(real({year:'2027'}).ranking).toEqual([])
    expect(scaled('401000.001')).toBeNull()
  })
  it('does not convert a sub-fen Studio override into a different boundary',()=>{
    const custom=structuredClone(rules)
    custom.comprehensiveIncome.basicDeductionAnnual=60000.001
    const result=calculateOwner(ownerExample,custom)
    expect(result.status).toBe('ready')
    if(result.status==='ready') {
      expect(result.plans[0].s).toBeNull()
      expect(result.ranking).toEqual([])
    }
  })
  it.each([{share:'-1'},{share:'0'},{share:'100.01'},{dividendC:'-1'},{wageB:'NaN'},{wageA:''},{staffE:'unknown'},
    {staffW:'full',staff:'1000'},{staffW:'part',staffWPart:'300000.01'},{costW:'full',staffW:'full'},
    {staff:'320000',staffW:'full',staffE:'full'},{dividendD:'250000'}])('rejects invalid fields %j',patch=>{
    const result=calculateOwner({...ownerExample,...patch},rules)
    expect(result.status).toBe('invalid')
    expect(Object.keys(result.errors).length).toBeGreaterThan(0)
    expect(result).not.toHaveProperty('plans')
  })
  it.each([{form:'multi'},{form:'other'},{territory:'cross'},{profits:'prior'},{share:'99.9999'}])('refuses outside scope %j',patch=>{
    expect(calculateOwner({...ownerExample,...patch},rules).status).toBe('outside')
  })
})

const audited:Partial<OwnerInput>={
  people:'20',assets:'8000000',deductions:'0',wageB:'300000',
  unitA:'50000',unitB:'50000',personalA:'30000',personalB:'30000',
  opening:'100000',cashAdjustment:'-50000',dividendC:'100000',dividendD:'0',
}
describe('3.0.1 · 2026 real schedules',()=>{
  it('H01 deducts embedded salary and contributions exactly once',()=>{
    for (const result of [real(audited),real({...audited,staff:'1150000',staffW:'full',staffE:'full'})]) {
      expect(result.k).toBe(400000000n)
      expect(result.plans[0]).toMatchObject({profit:65000000n,taxable:65000000n})
    }
  })
  it('H02 applies small enterprise and comprehensive income rates',()=>{
    expect(real(audited).plans[0]).toMatchObject({small:true,t:3250000n,n:61750000n,s:2508000n,received:24492000n})
  })
  it('H03 reconciles cash, tax, profit and the inclusive ceiling to the fen',()=>{
    expect(real(audited).plans[2]).toMatchObject({
      appropriation:6175000n,f:66750000n,ceiling:55575000n,dt:2000000n,received:32492000n,
      retained:51750000n,cash:56750000n,total:7758000n,feasible:true,
    })
    expect(real({...audited,dividendC:'555750'}).plans[2].feasible).toBe(true)
    const over=real({...audited,dividendC:'555750.01'})
    expect(over.plans[2]).toMatchObject({g:55575001n,executed:null,feasible:false})
    expect(over.ranking).not.toContain('C')
  })
  it.each([{industry:''},{assets:''},{year:'2028'},{opening:''},{cashAdjustment:''}])('H04 freezes dependent amounts for %j',patch=>{
    const result=real({...audited,...patch})
    expect(result.ranking).toEqual([])
    for (const plan of result.plans) {
      expect(plan.executed).toBeNull()
      expect(plan.t).toBe('opening' in patch || 'cashAdjustment' in patch ? 3250000n:null)
    }
  })
  it.each([
    ['none','0','none',55575000n,true],
    ['applies','338249.99','blocked',0n,false],
    ['applies','338250','released',55575000n,true],
    ['unknown','338250','unknown',null,false],
    ['applies','','unknown',null,false],
  ] as const)('D07 %s with reserve %s checks both reserves after appropriation',(reduction,discretionaryReserve,restriction,ceiling,feasible)=>{
    const result=real({...audited,reduction,discretionaryReserve})
    expect(result.plans[2]).toMatchObject({restriction,ceiling,feasible,g:10000000n,executed:feasible?10000000n:null})
    expect(result.ranking.includes('C')).toBe(feasible)
  })
  it('D07 rejects negative reserves and requests confirmation for old drafts',()=>{
    expect(calculateOwner({...ownerExample,discretionaryReserve:'-1'},rules).status).toBe('invalid')
    const old:Partial<OwnerInput>={...ownerExample}
    delete old.reduction
    delete old.discretionaryReserve
    expect(migrateOwnerInput(old)).toMatchObject({reduction:'unknown',discretionaryReserve:''})
    expect(real({reduction:'applies',discretionaryReserve:'338250',capital:'1000000.01',...audited}).ranking).toEqual([])
  })
  it('X10/X11 applies independent H and cash constraints to the isolated O02 fixture',()=>{
    for (const [limitC,capC,expected] of [['amount','0',0n],['amount','',null],['none','',40100000n]] as const){
      const c=stub({limitC,capC}).plans[2]
      expect(c.ceiling).toBe(expected)
      expect(c.feasible).toBe(limitC==='none')
    }
    expect(stub({extraC:''}).plans[2]).toMatchObject({ceiling:null,f:53600000n})
    expect(stub({cashAdjustment:'-600000'}).plans[2]).toMatchObject({f:-1400000n,gap:1400000n,ceiling:0n,executed:null})
  })
})
