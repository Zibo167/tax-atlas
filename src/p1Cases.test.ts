import { expect, it } from 'vitest'
import { discover } from './discovery'
import { plannerCount } from './catalog'
import { baseline, library, sources, activeRules } from './studioModel'
import { highlightRanges, searchAtlas, tableEntries } from './libraryIndex'
import { incomeRules, vatRules, cashRules, linkLabels, validity } from './policy'
import { smartDiagnostic } from './engines/cnSmartDiagnosticEngine'
import { smartPresets } from './planners/smartPresets'
import { comparisonSummary, formatSmartReportMarkdown, planRows, cashBasis } from './planners/smartReport'

it.each(['财税〔2016〕101号','财税[2016]101号','财税2016年101号','财税 (2016) 101 号','财税【2016】101号','财税（２０１６）１０１号'])(
  'T09 文号与解读 %s', query => {
    const { regulations, knowledge } = searchAtlas(library, query)
    expect(regulations).toContainEqual(expect.objectContaining({ docNumber:'财税〔2016〕101号', id:'cn-2016-101' }))
    expect(knowledge.map(e => e.id)).toContain('cn-iit-bonus-equity')
    const ref = '财税〔2016〕101号'
    expect(highlightRanges(ref, query)).toContainEqual([0, ref.length])
  })

it('T10 发文机关与同年同号消歧', () => {
  const docs = (q:string) => searchAtlas(library,q).regulations
  expect(docs('2026年第10号')).toContainEqual(expect.objectContaining({
    id:'cn-2026-10', authority:'财政部、税务总局', url:expect.stringContaining('c5247434'),
  }))
  expect(docs('2023年第1号').map(s => s.id)).toEqual(expect.arrayContaining(['cn-2023-1','cn-sta-2023-1']))
  for (const [q, hit, miss] of [
    ['国家税务总局公告2023年第1号','cn-sta-2023-1','cn-2023-1'],
    ['财政部、税务总局公告 2023 年 第 1 号','cn-2023-1','cn-sta-2023-1'],
  ]) {
    expect(docs(q).map(s => s.id)).toContain(hit)
    expect(docs(q).map(s => s.id)).not.toContain(miss)
  }
  expect(docs('国家税务总局公告2026年第10号').map(s => s.id)).not.toContain('cn-2026-10')
})

it.each(['小规模纳税人 季度30万','小规模纳税人 季300000','小规模纳税人 季度 30 万','小规模纳税人 月100000'])(
  'T10 组合检索 %s', query => {
    const { knowledge, regulations, tools } = searchAtlas(library, query)
    expect(knowledge.map(e => e.id)).toContain('cn-vat-2026-core')
    expect(regulations.map(s => s.id)).toContain('cn-2026-10')
    expect(tools.map(t => t.to)).toContain('/planners?tool=cn-entity-switch')
  })

it('T11 2026-12-29 五项有效期间独立', () => {
  expect(library.find(e => e.id === 'cn-iit-bonus-equity')).toMatchObject({
    effectiveTo:null, status:'部分政策将到期',
  })
  const [bonus, listed, privateEquity, pension, severance] = incomeRules
  for (const rule of [bonus, listed]) {
    expect(rule.effectiveTo).toBe('2027-12-31')
    expect(rule.effectiveTo! > '2026-12-29').toBe(true)
  }
  expect(pension).toMatchObject({effectiveFrom:'2024-01-01',publishedAt:'2024-12-13',docNumber:'财政部 税务总局公告2024年第21号'})
  for (const rule of [privateEquity,pension,severance]) {
    expect(rule).toMatchObject({effectiveTo:null,endStatus:'not_specified'})
    expect(validity(rule)).toContain('原文未列截止日')
  }
})

it('DEF-S1-01 · S1 区分 HMRC 专题页发布日期、政策起日和法规成文日', () => {
  const guides = ['uk-dividends', 'uk-cgt', 'uk-sdlt', 'uk-badr', 'uk-fig', 'uk-long-iht']
  for (const id of guides) {
    // HMRC explicitly labels both guidance pages “Published 6 April 2025”.
    const dated = id === 'uk-fig' || id === 'uk-long-iht'
    expect(sources.find(s => s.id === id), id).toMatchObject({
      linkType: 'topic',
      issuedAt: null,
      publishedAt: dated ? '2025-04-06' : null,
      effectiveFrom: dated ? '2025-04-06' : null,
    })
  }
  expect(sources.find(s => s.id === 'cn-vat-826')).toMatchObject({
    issuedAt: '2025-12-25', publishedAt: '2026-01-05', effectiveFrom: '2026-01-01',
  })
})

it('S1 保留原目录并分离链接、内容复核与适用期间', () => {
  const legacy = ["cn-npc-vat-law-2026","cn-sta-fgk","cn-mof-kjs","cn-caikuai-2016-22","cn-2023-12","cn-2023-19","cn-2023-30","cn-2023-25","cn-2016-101","cn-sta-2014-67","cn-gf-2023-13","cn-2022-34","cn-2020-3","cn-2015-101","cn-2023-7","cn-caishui-2009-59","cn-water-tax-2024-28","cn-customs-law-2024","cn-spc-spp-2024-4","cn-sta-2018-9","cn-sta-dta","us-irs-2026","us-irs-pub550","us-fasb-asc","us-ca-ftb","us-fl-dor","us-ny-dtf","us-wa-dor","us-de-corp","us-treasury-treaties","eu-vat-oss","uk-hmrc","fr-dgfip","cn-caishui-2008-83","cn-caishui-2017-39","cn-caishui-2013-103","cn-caishui-2025-4","cn-sta-2018-28","cn-mof-tech-2011-100","cn-cbec-9810-2025","cn-company-law-2024","oecd-beps-tp","cn-tax-admin-law","cn-npc-farmland-law","cn-mof-2023-10","cn-npc-vehicle-vessel-law","cn-npc-tonnage-law","cn-npc-tobacco-law","cn-social-security-law","cn-sta-2017-37","us-irs-payroll-fica","us-irs-corp-1120","us-irs-estate-gift","us-irs-excise-cbp","us-fincen-fbar","us-irs-83b-519","us-ca-cdtfa-edd","us-ny-estate-mctmt","us-tx-comptroller","us-fl-docstamp","us-wa-dor-bo-estate","us-de-rev","us-nv-tax","uk-hmrc-iht-sdlt","fr-dgfip-personal-2026","de-bmf-bzst","es-aeat"]
  expect(sources.map(s => s.id)).toEqual(expect.arrayContaining(legacy))
  expect(new Set(sources.map(s => s.id)).size).toBe(sources.length)
  expect(new Set(sources.map(s => s.linkType))).toEqual(new Set(Object.keys(linkLabels)))
  for (const s of sources) {
    expect(new URL(s.url).protocol).toBe('https:')
    expect(s.linkCheckedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(s.auditNote).toBeTruthy()
    expect(s.endStatus === 'dated').toBe(!!s.effectiveTo)
    if (s.linkType === 'direct') {
      expect(s.clause).toBeTruthy()
      expect(s.contentReviewedAt).toBeTruthy()
      expect(new URL(s.url).pathname).not.toBe('/')
    }
    if (s.linkType === 'pending' || s.linkType === 'search') expect(s.contentReviewedAt).toBeNull()
  }
  for (const r of [...incomeRules, ...cashRules, ...vatRules]) {
    expect(r.references.every(s => s.contentReviewedAt && s.clause)).toBe(true)
  }
  expect(vatRules[0].url).toBe(baseline.cn.smallScaleVat.transitionUrl)
  expect(vatRules[1].effectiveTo).toBe('2025-12-31')
  const uk = sources.filter(s => ['uk-hmrc','uk-hmrc-iht-sdlt','uk-cgt','uk-sdlt','uk-dividends'].includes(s.id))
  expect(new Set(uk.map(s => s.url)).size).toBe(5)
})

const sample = smartPresets[1].input
it('S2 默认及收入变化后，税负和现金由方案减基线', () => {
  for (const [annualSalary,tax,net,nextTax,nextNet] of [[240000,35560,342040,13880,330120],[308765,49313,397052,20972.76,386291.04]]) {
    const input = {...sample,annualSalary}
    const r = smartDiagnostic(input,baseline.cn,'tax')
    expect(r.baseline).toMatchObject({tax,net})
    expect(r.best).toMatchObject({tax:nextTax,net:nextNet})
    expect(r.flow.taxChange).toBeCloseTo(nextTax-tax)
    expect(r.flow.netChange).toBeCloseTo(nextNet-net)
    const summary = comparisonSummary(r,baseline.cn)
    const md = formatSmartReportMarkdown(input,r,baseline.cn)
    for (const line of [summary.label,...summary.metrics.flatMap(m => [m.title,m.values]),...summary.details,cashBasis]) {
      expect(md).toContain(line)
    }
    if (annualSalary === 240000) {
      expect(md).toContain('当年税负减少 21,680 元')
      expect(md).toContain('可支配现金减少 11,920 元')
    }
  }
})

it.each(smartPresets)('S2 按优先项排序及资金勾稽 $label', ({input}) => {
  for (const priority of ['tax','net'] as const) {
    const r = smartDiagnostic(input,baseline.cn,priority)
    const sorted = r.order.flatMap(i => r.plans[i] ? [r.plans[i][priority]] : [])
    expect(sorted).toEqual([...sorted].sort((a,b)=>priority === 'tax' ? a-b : b-a))
    expect(planRows(r)[0][0]).toContain(r.best.name)
    const f = r.flow
    expect(f.pension + f.annuity + f.fund + f.health).toBeCloseTo(r.best.payments)
    expect(f.netChange).toBeCloseTo(-f.taxChange-r.best.payments-f.maintenance)
  }
})

it('S1 S2 本地税优参数在报告列明，输入变化即时重算', () => {
  const rules = activeRules('cn',{'smartPlanning.taxAdvHealthInsuranceAnnualCap':1800})
  const r = smartDiagnostic(sample,rules)
  const md = formatSmartReportMarkdown(sample,r,rules,true)
  expect(md).toContain('已自定义')
  expect(md).toContain('smartPlanning.taxAdvHealthInsuranceAnnualCap 2400 → 1800')
  expect(r.flow.health).toBe(1800)
  for (const flag of ['considerPersonalPension','considerEnterpriseAnnuity','considerTaxAdvHealth','childrenCount']) {
    const next = smartDiagnostic({...sample,[flag]:flag === 'childrenCount' ? 0 : false},rules)
    expect(next.flow.netChange).not.toBe(r.flow.netChange)
  }
  expect(baseline.cn.smartPlanning.taxAdvHealthInsuranceAnnualCap).toBe(2400)
})

it('S4 保留全量语料、速查表和计算器', () => {
  expect([library.length,tableEntries(library).length,plannerCount]).toEqual([98,71,12])
})

it.each(['财税〔2016〕101号','财税[2016]101号','财税2016年101号'])('T09 · 双专区共用检索 %s', query => {
  const { regulations, knowledge } = discover(library,query,'all')
  expect(regulations.filter(s=>s.id==='cn-2016-101')).toHaveLength(1)
  expect(knowledge.filter(e=>e.id==='cn-iit-bonus-equity')).toHaveLength(1)
})

it('T10 · 跨专区检索连接公告、起征点和经营测算', () => {
  const transition = { id:'cn-2026-10', authority:'财政部、税务总局', docNumber:'财政部 税务总局公告2026年第10号' }
  for (const query of ['2026年第10号','小规模纳税人 季度30万']) {
    expect(discover(library,query,'all').regulations).toContainEqual(expect.objectContaining(transition))
  }
  const { knowledge, tools } = discover(library,'小规模纳税人 季度30万','all')
  expect(JSON.stringify(knowledge.find(e=>e.id==='cn-vat-2026-core'))).toContain('单季恰好30万元应计3,000元')
  expect(tools.map(t=>t.to)).toContain('/planners?tool=cn-entity-switch')
})

it('S1 · 直链与专题按原文范围列示，不把关联文件、检索页或未核附录标为已核条款', () => {
  const source = (id:string) => sources.find(s=>s.id===id)!
  expect(source('cn-city-tax').docNumber).toBe('主席令第五十一号')
  expect(source('cn-caishui-2008-83').clause).toBe('第一、二条')
  expect(source('cn-cbec-9810-2025').clause).toContain('第二条第（一）项')
  expect(source('cn-sta-dta')).toMatchObject({linkType:'search',contentReviewedAt:null})
  expect(source('us-ny-dtf')).toMatchObject({linkType:'topic',contentReviewedAt:null})
  for (const id of ['cn-2023-7','cn-water-tax-2024-28','cn-sta-2017-37','cn-caishui-2008-83']) {
    expect(source(id).title).not.toMatch(/120%|2024年12月1日|及 7 号公告|企税不得扣除/)
  }
})

it('S1 · 区分低价转股正当理由、税务告知后补救和按期起征点', () => {
  const equity = library.find(e=>e.id==='cn-iit-property-equity-transfer')!
  expect(equity.title).not.toContain('六大正当理由')
  const invoice = library.find(e=>e.id==='cn-prac-invoice-28-notice')!
  const table = JSON.stringify(invoice.rateTable)
  for (const term of ['被告知之日起 60 日','非现金付款凭证','增值税起征点','收款凭证和内部凭证']) {
    expect(table).toContain(term)
  }
  expect(JSON.stringify(invoice)).not.toMatch(/60 天 4 项|≤ 500 元/)
})
