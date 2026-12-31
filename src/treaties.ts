import { comparisons } from './data'

export const countries: Record<string, string> = {
  CN:'中国', US:'美国', UK:'英国', FR:'法国', DE:'德国', ES:'西班牙', NL:'荷兰', IE:'爱尔兰',
}
export const directions = comparisons.treatyLookup
const key=(a:string,b:string)=>[a,b].sort().join('–')
const pct=(r:number)=>Number((100*r).toFixed(3))+'%'
const grouped = new Map<string,typeof directions>()
for (const t of directions) {
  const id=key(t.source,t.recipient)
  grouped.set(id,[...(grouped.get(id)??[]),t])
}

// The lookup is directional. Matrix annotations belong to the unordered pair.
export const treatyPairs = Array.from(grouped,([id,flows])=>{
  const t=flows[0]
  const parties=[countries[t.source],countries[t.recipient]]
  const annotated=comparisons.dtaMatrix.find(r=>r.pair.includes(id) || r.pair.includes(id.split('–').reverse().join('–')))
  const row=annotated ?? {
    corridor:t.source==='US'?'美欧协定':'中欧协定', pair:parties.join(' ↔ ')+' ('+t.source+'–'+t.recipient+')',
    dividends:'个人 '+pct(t.dividendRates.individual)+'，企业按持股档位另查',
    interest:pct(t.interestRate), royalties:pct(t.royaltyRate),
    antiAbuse:t.source==='US' && t.recipient==='NL'?'个人核协定居民及受益所有人，企业另核 LOB 与总部公司等测试':'具体条件见分主体查表清单',
  }
  const route=flows.map(f=>countries[f.source]+' → '+countries[f.recipient]).join('、')
  const personal={...row, dividends:'个人 '+pct(t.dividendRates.individual),
    antiAbuse:'核实个人税收居民身份、受益所有人资格与留存资料'}
  return {row,personal,route,parties,flows}
})
export const coverage=treatyPairs.length+' 对协定 · '+directions.length+' 个支付方向'
export const coverageNote='仅收录所列方向。未列组合或反向支付须另查原协定，不推定无协定或同税率。'

type Flow = typeof directions[number]
export function withholdingComparison(treaty:Flow, tier:keyof Flow['dividendRates'], year:number) {
  const recipientType=tier==='individual'?'individual':'company'
  const conditions=comparisons.treatyConditions.find(t=>t.source===treaty.source &&
    t.recipient===treaty.recipient && t.year===year)?.conditions
  const domestic=conditions && comparisons.domesticWithholding.find(d=>d.source===treaty.source &&
    d.recipientType===recipientType && d.fromYear<=year && d.toYear>=year)
  const row=(label:string, statutory:number|null|undefined, rate:number|null)=>{
    const treatyRate=domestic ? rate : null
    return {label,statutory:statutory??null,treatyRate,
      difference:statutory==null || treatyRate==null ? null : Math.round((statutory-treatyRate)*10000)/100}
  }
  return {domestic,conditions,rows:[
    row('股息',domestic?.dividend,treaty.dividendRates[tier]),
    row('利息',domestic?.interest,treaty.interestRate),
    row('特许权使用费',domestic?.royalty,treaty.royaltyRate),
    row('设备特许权使用费',domestic?.equipment,treaty.source==='US' && treaty.recipient!=='CN'?null:treaty.royaltyEquipmentRate),
  ]}
}
