import { describe, expect, it } from 'vitest'
import { treatyLookup } from '../../../data/comparisons.json'
import { plannerNames } from '../../catalog'
import { officialById } from '../../studioModel'
import { assessResidency, withholdingRates, type Ownership, type ResidencyInput } from '../crossBorderWizard'

const days: ResidencyInput = {
  chinaDays:0, usDays:0, usPrior:0, usPrior2:0, ukDays:0,
  chinaDomicile:false, f1Exempt:false, ukArriver:false,
}
const assess = (inputs: Partial<ResidencyInput>)=>assessResidency({...days,...inputs})

describe('residency screening',()=>{
  it('checks the Chinese six-year exemption only for a resident without domicile',()=>{
    expect(assess({chinaDays:182})).toMatchObject({chinaResident:false,checkSixYears:false})
    expect(assess({chinaDays:183})).toMatchObject({chinaResident:true,checkSixYears:true})
    expect(assess({chinaDomicile:true})).toMatchObject({chinaResident:true,checkSixYears:false})
    expect(assess({chinaDomicile:true,chinaDays:365}).checkSixYears).toBe(false)
  })

  it('requires 31 current US days even with over 183 weighted days',()=>{
    expect(assess({usDays:30,usPrior:360,usPrior2:360})).toMatchObject({weightedDays:210,usResident:false})
    expect(assess({usDays:31,usPrior:360,usPrior2:192})).toMatchObject({weightedDays:183,usResident:true})
  })

  it('uses the exact weighted threshold even at one sixth of a day below it',()=>{
    const justBelow=assess({usDays:120,usPrior:121,usPrior2:135})
    expect(justBelow.sptDays).toBeCloseTo(182+5/6)
    expect(justBelow.usResident).toBe(false)
    expect(assess({usDays:120,usPrior:121,usPrior2:136})).toMatchObject({sptDays:183,usResident:true})
    expect(assess({usDays:183})).toMatchObject({usResident:true,capitalGainsWarning:false})
  })

  it('excludes F-1 days from SPT while applying §871(a)(2) to physical days only',()=>{
    expect(assess({f1Exempt:true,usDays:182,usPrior:180})).toMatchObject({
      weightedDays:242,sptDays:0,usResident:false,capitalGainsWarning:false,
    })
    expect(assess({f1Exempt:true,usDays:183})).toMatchObject({
      weightedDays:183,sptDays:0,usResident:false,capitalGainsWarning:true,
    })
  })

  it('flags potential FIG relief for a qualifying UK arrival at the automatic threshold',()=>{
    expect(assess({ukDays:182,ukArriver:true})).toMatchObject({ukAutomatic:false,checkFig:false})
    expect(assess({ukDays:183})).toMatchObject({ukAutomatic:true,checkFig:false})
    expect(assess({ukDays:183,ukArriver:true})).toMatchObject({ukAutomatic:true,checkFig:true})
  })
})

describe('treaty withholding',()=>{
  const rates=(source:string,recipient:string,tier:Ownership)=>
    withholdingRates(treatyLookup.find(t=>t.source===source&&t.recipient===recipient)!,tier)

  it('covers each valid source and recipient once, with four rows for all ownership tiers',()=>{
    expect(treatyLookup).toHaveLength(14)
    const tiers:Ownership[]=['individual','corpUnder10','corp10To24','corp25Plus','corp80Plus']
    for(const source of ['CN','US']){
      for(const recipient of ['CN','US','UK','FR','DE','ES','NL','IE']){
        const matches=treatyLookup.filter(t=>t.source===source&&t.recipient===recipient)
        if(source===recipient){
          expect(matches).toHaveLength(0)
          continue
        }
        expect(matches).toHaveLength(1)
        const [treaty]=matches
        expect(treaty.requirements.length).toBeGreaterThan(0)
        expect(officialById.has(treaty.articleId)).toBe(true)
        expect(plannerNames[treaty.plannerId ?? 'us-nra-ucits']).toBeTruthy()
        for(const tier of tiers){
          const rows=withholdingRates(treaty,tier)
          expect(rows.map(r=>r.treatyRate)).toEqual([
            treaty.dividendRates[tier],treaty.interestRate,treaty.royaltyRate,treaty.royaltyEquipmentRate,
          ])
          for (const row of rows) {
            expect(row.statutory).toBe(source==='CN'?0.1:0.3)
            expect(row.savingsPoints).toBeCloseTo((row.statutory-row.treatyRate)*100)
          }
        }
      }
    }
  })

  it('distinguishes Spanish and German equipment royalties on China-source income',()=>{
    expect(rates('CN','ES','individual').map(row=>row.treatyRate)).toEqual([.1,.1,.1,.1])
    expect(rates('CN','ES','corp25Plus').map(row=>row.treatyRate)).toEqual([.05,.1,.1,.1])
    expect(rates('CN','DE','corp25Plus').map(row=>row.treatyRate)).toEqual([.05,.1,.1,.06])
  })

  it.each(['DE','ES'])('applies US dividend tiers and zero interest and royalties for %s',recipient=>{
    expect(rates('US',recipient,'individual')[0].treatyRate).toBe(.15)
    expect(rates('US',recipient,'corp10To24')[0].treatyRate).toBe(.05)
    expect(rates('US',recipient,'corp80Plus').map(row=>row.treatyRate)).toEqual([0,0,0,0])
  })

  it('preserves the uniform China–US dividend cap and separate equipment rate in both directions',()=>{
    expect(rates('US','CN','individual').map(r=>r.savingsPoints)).toEqual([20,20,20,23])
    expect(rates('CN','US','corp80Plus').map(r=>r.savingsPoints)).toEqual([0,0,0,3])
    expect(rates('US','CN','corp80Plus')[0].treatyRate).toBe(.1)
  })

  it('keeps genuine zero treaty rates and the Irish 80% ownership exception',()=>{
    expect(rates('CN','FR','corp10To24')[0].treatyRate).toBe(.1)
    expect(rates('CN','FR','corp25Plus').map(r=>r.savingsPoints)).toEqual([5,0,0,4])
    expect(rates('US','UK','corpUnder10')[0].treatyRate).toBe(.15)
    expect(rates('US','UK','corp10To24')[0].treatyRate).toBe(.05)
    expect(rates('US','UK','corp80Plus').map(r=>r.treatyRate)).toEqual([0,0,0,0])
    expect(rates('US','IE','corp80Plus')[0]).toMatchObject({treatyRate:.05,savingsPoints:25})
  })
})
