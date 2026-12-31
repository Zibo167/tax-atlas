import { expect, it } from 'vitest'
import { discover, filterEntries } from './discovery'
import { library, sources } from './studioModel'
import { matchSources } from './libraryIndex'
import { discoveryPath, scoped } from './scope'
import { buildAudienceCatalog, countCatalog } from './audienceCatalog'
import { plannerKey } from './planners/usePlannerDraft'

it('V06 retains independent facets but never transports unrelated query parameters', () => {
  const params = new URLSearchParams('q=年终奖&topic=P1&group=T1&year=2026&kind=解读&cost=89000&entry=old')
  const path = scoped(discoveryPath('/library',params),'business')
  expect(decodeURIComponent(path)).toBe('/library?q=年终奖&group=T1&topic=P1&year=2026&kind=解读&scope=business')
  expect(filterEntries(library,params,new Set()).map(e=>e.id)).toContain('cn-iit-bonus-equity')
})

it.each([
  ['年终奖','personal','cn-iit-bonus-equity','cn-prac-iit-annual-filing','cn-salary-bonus'],
  ['年终奖','business','cn-acc-payroll-sharebased','cn-cit-deduction-caps',''],
  ['股东分红','personal','cn-iit-dividend-capital','cn-iit-property-equity-transfer','cn-property-invest'],
  ['股东分红','business','cn-ind-startup-lifecycle','cn-iit-dividend-capital','cn-entity-switch'],
] as const)('V07 prioritizes %s in %s', (q,scope,first,second,tool) => {
  const {knowledge, tools} = discover(library,q,scope)
  expect(knowledge.slice(0,2).map(e=>e.id)).toEqual([first,second])
  if (tool) expect(tools[0].to).toContain(tool)
})

it('V07/V29 deduplicates each group by stable ID while preserving separate table objects', () => {
  const items = buildAudienceCatalog()
  expect(countCatalog([...items,...items]).unique).toBe(294)
  const added = ['cn-owner-company','cn-cit-law','cn-cit-regulations','cn-sta-2009-3','cn-sta-2018-61','cn-hpf-2019','cn-hpf-2026']
  expect(countCatalog(items.filter(i=>!added.includes(i.id))).unique).toBe(287)
  for (const q of ['股东分红','增值税','年终奖','股权激励']) {
    const {knowledge,tools,regulations,tables} = discover([...library,...library],q,'all')
    for (const rows of [knowledge,regulations,tables]) expect(new Set(rows.map(e=>e.id)).size).toBe(rows.length)
    expect(new Set(tools.map(t=>t.to)).size).toBe(tools.length)
  }
  const corporate = library.find(e=>e.id==='cn-acc-payroll-sharebased')!
  expect(discover(library,corporate.title,'personal').knowledge[0].id).toBe(corporate.id)
})

it.each(['财税〔2016〕101号','财税[2016]101号','财税2016年101号'])('V08 resolves %s to one official ID and its commentary', q => {
  for (const scope of ['all','business','personal'] as const) {
    const result = discover(library,q,scope)
    expect(result.regulations.map(s=>s.id)).toEqual(['cn-2016-101'])
    expect(result.knowledge.map(e=>e.id)).toContain('cn-iit-bonus-equity')
  }
})

it('V08 keeps two isolated issuers of the same year and number separate', () => {
  const directory = [
    {...sources[0], id:'one', authority:'国家税务总局', docNumber:'国家税务总局公告2031年第77号'},
    {...sources[0], id:'two', authority:'财政部 国家税务总局', docNumber:'财政部 税务总局公告2031年第77号'},
  ]
  expect(matchSources('2031年第77号',directory).map(s=>s.authority)).toEqual(directory.map(s=>s.authority))
  expect(matchSources('税务总局公告[2031]77号',directory)).toEqual([directory[0]])
  expect(matchSources('财政部、税务总局公告2031年77号',directory)).toEqual([directory[1]])
})

it('V12/V24 isolates planner drafts by edition, year and tool', () => {
  const rules = {taxYear:2026,version:'1',id:'cn'}
  const keys = [plannerKey('a',rules), plannerKey('b',rules), plannerKey('a',{...rules,version:'2'}),
    plannerKey('a',{...rules,taxYear:2027})]
  expect(new Set(keys).size).toBe(4)
})

const corpus=[
  '分红','股东分红','公司分红','利润分配','老板工资','给自己发工资还是分红','老板与企业','年终奖怎么发',
  '年终奖','研发费用加计扣除','小规模纳税人 季度30万','2026年第10号','财税〔2016〕101号','财税[2016]101号','财税2016年101号','TaxAtlas无结果样本Q73',
]
it.each(corpus.map((q,i)=>[i+1,q] as const))('D06 Q%i · %s',(id,q)=>{
  for(const scope of ['all','business','personal'] as const) {
    const {guides,tools,knowledge,regulations,tables}=discover(library,q,scope)
    const links=guides.map(g=>g.to).join(' ')
    const titles=guides.map(g=>g.title).join(' ')
    if (id<=7) {
      expect(links).toContain('cn-owner-company')
      expect(knowledge[0]?.jurisdiction).toBe('CN')
      if (id<=4) {
        expect(titles).toMatch(/自然人股东.*居民企业股东.*不得套用.*跨境股息/)
        if(id===4) expect(guides[0].title).toMatch(/法定与任意公积金.*决议.*扣缴.*应付股利/)
      } else {
        expect(links).toContain('cn-entity-switch')
        expect(titles).toContain('国税函〔2009〕3号')
        expect(titles).toContain('主体未确定')
      }
    } else if (id<=9) {
      expect(guides[0].to).toContain(scope==='business'?'cn-acc-payroll-sharebased':'cn-salary-bonus')
      expect(tools[0].to).toContain('cn-salary-bonus')
      expect(titles).toContain('扣缴')
    } else if (id===10) {
      expect(knowledge[0].id).toBe('cn-cit-assets-rd')
      expect(titles).toContain('行业')
      expect(titles).not.toContain('%')
    } else if (id===11) {
      expect(tools.some(t=>t.to.includes('cn-entity-switch'))).toBe(true)
      expect(regulations.map(s=>s.id)).toContain('cn-2026-10')
    } else if(id<=15) {
      expect(guides).toEqual([])
      expect(regulations[0].id).toBe(id===12?'cn-2026-10':'cn-2016-101')
    } else expect([...guides,...tools,...knowledge,...regulations,...tables]).toEqual([])
  }
})
it.each(['股东薪酬','负责人薪资','发薪与分红比较','给自己开工资还是拿分红？','公司给股东分红','全年一次性奖金怎么发','年终奖金如何计税'])('D06 maps oral phrasing %s with a China filter',q=>{
  const params=new URLSearchParams('group=T1')
  const rows=filterEntries(library,params,new Set())
  const hit=discover(rows,q,'business',params)
  expect(hit.guides.some(g=>g.to.includes(q.includes('奖')?'cn-salary-bonus':'cn-owner-company'))).toBe(true)
  expect(hit.knowledge.length).toBeGreaterThan(0)
})
it('D06 keeps international material reachable and avoids the individual simulator for corporate recipients',()=>{
  expect(discover(library,'利润分配','all').knowledge.some(e=>/反避税/.test(e.title))).toBe(true)
  const result=discover(library,'居民企业间股息','business')
  expect(result.guides[0].to).toContain('cn-cit-core-income')
  expect([...result.guides,...result.tools].some(t=>t.to.includes('cn-owner-company'))).toBe(false)
})

it('D06 normalizes spoken VAT thresholds without overriding document numbers',()=>{
  const r=discover(library,'小规模按季三十万怎么交税','business')
  expect(r.regulations.map(s=>s.id)).toContain('cn-2026-10')
  expect(r.tools.some(t=>t.to.includes('cn-entity-switch'))).toBe(true)
  expect(discover(library,'财政部 税务总局公告2023年第30号','business').regulations[0].id).toBe('cn-2023-30')
})
