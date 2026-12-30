// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { cleanup, configure, fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { comparisons, DataProvider } from './data'
import { searchLibrary } from './libraryIndex'
import { library, sources } from './studioModel'
import { chinaTaxCoverage, statutoryTaxes } from './libraryModules'
import { matrices, plannerNames, wizardTab } from './catalog'
import { reviewCards } from './reviewCards'

// Load the real lazy route and its chart dependencies during collection, outside timed interactions.
import './Planners'
import './planners/China'

const coverageStats = ['98 篇词条','71 张速查表','94 条官方来源']

beforeAll(()=>{
  // jsdom lacks these layout and native dialog APIs.
  configure({asyncUtilTimeout:5000})
  const environment = Reflect.get(globalThis, 'jsdom')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:environment.window.localStorage})
  HTMLElement.prototype.getBoundingClientRect=()=>new DOMRect(0,0,480,300)
  Object.defineProperties(HTMLElement.prototype,{
    clientWidth:{configurable:true,value:480},
    clientHeight:{configurable:true,value:300},
  })
  vi.stubGlobal('scrollTo',vi.fn())
  vi.stubGlobal('ResizeObserver',class {observe(){} unobserve(){} disconnect(){}})
  HTMLElement.prototype.scrollIntoView=vi.fn()
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  HTMLDialogElement.prototype.close=function(){this.open=false}
})
afterEach(()=>{
  cleanup()
  localStorage.clear()
  window.sessionStorage.clear()
  vi.restoreAllMocks()
  delete document.documentElement.dataset.theme
})
function visit(route='/'){
  const user=userEvent.setup()
  render(<MemoryRouter initialEntries={[route]}><DataProvider><App/></DataProvider></MemoryRouter>)
  return user
}

it.each([
  ['2023年第30号','cn-iit-bonus-equity'],
  ['wash sale','us-fed-loss-harvesting'],
  ['LTCG','us-fed-invest-core'],
  ['LOB','eu-us-dta-lob'],
  ['待转销项税额','cn-acc-cas14-revenue'],
  ['IRC §1(h)','us-fed-invest-core'],
])('indexes %s in multilingual, source or accounting fields',(q,id)=>{
  expect(searchLibrary(library,q).some(e=>e.id===id)).toBe(true)
})

it('opens global search and routes from a highlighted result to its calculator',async()=>{
  const user=visit()
  await user.keyboard('{Control>}k{/Control}')
  const dialog=screen.getByRole('dialog')
  await user.type(within(dialog).getByRole('textbox'),'2023年第30号')
  await user.click(within(dialog).getByText(/年终奖六大盲区/))
  expect(document.querySelector('article mark')?.textContent).toBe('2023年第30号')
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.click(within(screen.getByRole('article')).getByRole('link',{name:/工资与年终奖/}))
  expect(await screen.findByText('建议年终奖')).toBeTruthy()
  expect(document.querySelector('.tool-chart svg.recharts-surface')).toBeTruthy()
})

it('opens the complete handbook with a navigable table of contents for the active article',async()=>{
  const user=visit('/library')
  expect(library).toHaveLength(98)
  expect(sources.filter(s=>!['cn-cit-law','cn-cit-regulations','cn-sta-2009-3','cn-sta-2018-61','cn-hpf-2019','cn-hpf-2026'].includes(s.id))).toHaveLength(88)
  expect(sources).toHaveLength(94)
  const stats=document.querySelector('.library-stats')!.textContent
  for(const count of [...coverageStats,'12 个计算器']) expect(stats).toContain(count)
  expect(statutoryTaxes).toHaveLength(18)
  expect(chinaTaxCoverage(library)).toBe('18/18')
  expect(chinaTaxCoverage(library.filter(e=>!e.taxType.startsWith('增值税')))).toBe('17/18')
  const tree=screen.getByRole('navigation',{name:'章节目录'})
  expect([...tree.querySelectorAll('.volume>summary small')].map(n=>n.textContent)).toEqual(['45 篇','19 篇','21 篇','13 篇'])
  await user.click(within(tree).getByRole('button',{name:'全部展开'}))
  expect(tree.querySelectorAll('details:not([open])')).toHaveLength(0)
  expect([...tree.querySelectorAll('.topics button')].map(b=>b.getAttribute('title'))).toEqual(library.map(e=>e.title))
  const article=screen.getByRole('article')
  expect(article.querySelector('h2')?.textContent).toBe(library[0].title)
  expect(article.querySelectorAll('.framework dt')).toHaveLength(3)
  expect(article.querySelector('.framework')?.textContent).toContain(library[0].legalFramework!.taxBaseAndFormula)
  const table=within(article).getByRole('table',{name:library[0].rateTable!.caption})
  expect(table.querySelectorAll('tbody tr')).toHaveLength(library[0].rateTable!.rows.length)
  expect(within(table).getByText('13%（基本税率）')).toBeTruthy()
  expect(article.querySelector('.redline')?.textContent).toBe(library[0].complianceRedlines![0])
  expect(article.querySelectorAll('.source-link')).toHaveLength(library[0].sourceIds.length)
  const toc=within(article).getByRole('navigation',{name:'本篇目录'})
  expect([...toc.querySelectorAll('a')].map(a=>a.textContent)).toEqual(
    ['构成要素','税率速查表','核心规则','细枝末节','合规红线','官方来源'])
  for(const link of toc.querySelectorAll('a')) expect(article.querySelector(link.hash)).toBeTruthy()
  expect(within(article).queryByRole('button',{name:/上一章/})).toBeNull()
})

it('reads across chapter groups, follows related links and returns via the tree',async()=>{
  const user=visit('/library')
  const tree=screen.getByRole('navigation',{name:'章节目录'})
  await user.click(within(tree).getByRole('button',{name:'关税与跨境电商进口税'}))
  expect(screen.getByRole('article').querySelector('h2')?.textContent).toBe(library[7].title)
  await user.click(screen.getByRole('button',{name:/下一章/}))
  expect(tree.querySelector('[aria-current]')?.getAttribute('title')).toBe(library[8].title)
  expect(tree.querySelector('.chapter[open] summary')?.textContent).toContain('第二编 中国企业所得税法')
  await user.click(screen.getByRole('button',{name:/上一章/}))
  expect(tree.querySelector('[aria-current]')?.getAttribute('title')).toBe(library[7].title)
  await user.click(within(tree).getByRole('button',{name:'增值税 · 总则与税率'}))
  await user.click(within(screen.getByRole('article')).getByRole('button',{name:/增值税会计处理规定/}))
  expect(tree.querySelector('[aria-current]')?.textContent).toBe('增值税全套会计核算')
})

it('does not substitute the first article for an unknown or filtered-out link',async()=>{
  const user=visit('/library?entry=missing-draft')
  expect(screen.queryByRole('article')).toBeNull()
  await user.click(screen.getByRole('button',{name:'查看全部词条'}))
  expect(screen.getByRole('article').querySelector('h2')?.textContent).toBe(library[0].title)
  cleanup()
  const second=visit('/library?entry=cn-vat-2026-core&group=ACC')
  expect(screen.queryByRole('article')).toBeNull()
  await second.click(screen.getByRole('button',{name:'清除筛选并阅读'}))
  expect(screen.getByRole('article').querySelector('h2')?.textContent).toBe(library[0].title)
})

it('filters by status and tag and resets filters without losing the query',async()=>{
  const user=visit('/library?q=增值税')
  await user.selectOptions(screen.getByLabelText('效力状态'),'2026新法施行')
  await user.selectOptions(screen.getByLabelText('实务标签'),'流转税')
  const matches=searchLibrary(library,'增值税')
  const filtered=matches.filter(e=>e.status==='2026新法施行'&&e.tags.includes('流转税'))
  expect(document.querySelectorAll('.entry-card')).toHaveLength(filtered.length)
  await user.click(screen.getByRole('button',{name:'重置筛选'}))
  expect(document.querySelectorAll('.entry-card')).toHaveLength(matches.length)
})

it('filters the card stream and opens a full reader with both journal sides and tax adjustments',async()=>{
  const user=visit('/library')
  await user.click(screen.getByRole('button',{name:'检索流'}))
  expect(document.querySelectorAll('.entry-card')).toHaveLength(library.length)
  expect(document.querySelectorAll('.card-stream .bookmark-button')).toHaveLength(library.length)
  await user.selectOptions(screen.getByLabelText('司法辖区'),'ACC')
  expect(document.querySelectorAll('.entry-card')).toHaveLength(19)
  await user.selectOptions(screen.getByLabelText('内容性质'),'会计分录')
  expect(document.querySelectorAll('.entry-card')).toHaveLength(library.filter(e=>e.domain==='accounting'&&(e.journalEntries?.length||e.category==='会计分录')).length)
  await user.click(screen.getByRole('button',{name:/^ACC .*企业会计准则第14号/}))
  const article=within(screen.getByRole('article'))
  expect(article.getAllByText('贷').length).toBeGreaterThan(0)
  expect(article.getAllByText('借').length).toBeGreaterThan(0)
  expect(article.getByText('差异与调整')).toBeTruthy()
  expect(article.queryByRole('link',{name:'构成要素'})).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('filters all tables, highlights a bold cell and links to the original article and back',async()=>{
  const user=visit('/library?mode=tables')
  const hub=screen.getByRole('region',{name:'速查表总汇'})
  const tables=library.filter(e=>e.rateTable)
  expect(hub.querySelectorAll('table.atlas-table')).toHaveLength(tables.length)
  expect([...hub.querySelectorAll('tbody')].map(el=>el.rows.length)).toEqual(tables.map(e=>e.rateTable!.rows.length))
  expect([...hub.querySelectorAll('a')].map(a=>a.search)).toEqual(tables.map(e=>'?entry='+e.id))
  expect(hub.textContent).not.toContain('**')
  await user.selectOptions(screen.getByLabelText('司法辖区'),'T1')
  expect(hub.querySelectorAll('table')).toHaveLength(32)
  await user.selectOptions(screen.getByLabelText('内容性质'),'细枝末节')
  await user.selectOptions(screen.getByLabelText('实务标签'),'行业实务')
  expect(hub.querySelectorAll('table')).toHaveLength(5)
  await user.selectOptions(screen.getByLabelText('效力状态'),'现行有效')
  expect(hub.querySelectorAll('table')).toHaveLength(4)
  await user.type(screen.getByLabelText('搜索知识库'),'9810')
  const entry=library.find(e=>e.id==='cn-ind-export-cbec')!
  const table=within(hub).getByRole('table',{name:entry.rateTable!.caption})
  expect(table.querySelector('strong mark')?.textContent).toBe('9810')
  expect(hub.querySelector('.table-source')?.textContent).toBe(entry.title)
  const link=within(hub).getByRole<HTMLAnchorElement>('link',{name:'查看完整法条'})
  expect(link.search).toContain('entry='+entry.id)
  expect(link.search).not.toContain('mode=')
  await user.click(link)
  expect(screen.getByRole('button',{name:'百科目录',pressed:true})).toBeTruthy()
  expect(screen.getByRole('article').querySelector('h2')?.textContent).toBe(entry.title)
  expect(document.querySelector('.entry table strong mark')?.textContent).toBe('9810')
  await user.click(screen.getByRole('button',{name:/返回速查表总汇/}))
  expect(screen.getByRole('status').textContent).toContain('1 张匹配速查表')
  expect(screen.getByLabelText<HTMLSelectElement>('实务标签').value).toBe('行业实务')
  await user.click(screen.getByRole('button',{name:'重置筛选'}))
  expect(screen.getByLabelText<HTMLInputElement>('搜索知识库').value).toBe('9810')
  await user.type(screen.getByLabelText('搜索知识库'),'x')
  await user.click(screen.getByRole('button',{name:'查看全部速查表'}))
  expect(document.querySelectorAll('.tables-hub table')).toHaveLength(tables.length)
})

it('persists bookmarks from both title bars and filters all three modes, including removals',async()=>{
  const user=visit('/library')
  const [first,second]=library
  const key='taxatlas:bookmarks:v1'
  const bookmark=(title:string)=>screen.getByRole('button',{name:'收藏词条：'+title})
  const filter=(count:number)=>screen.getByRole('button',{name:'仅看收藏 ('+count+')'})
  expect(bookmark(first.title).getAttribute('aria-pressed')).toBe('false')
  await user.click(bookmark(first.title))
  expect(bookmark(first.title).getAttribute('aria-pressed')).toBe('true')
  await user.click(screen.getByRole('button',{name:'检索流'}))
  await user.click(bookmark(second.title))
  expect(document.querySelectorAll('.entry-card')).toHaveLength(library.length)
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([first.id,second.id])
  cleanup()
  const reader=visit('/library')
  await reader.click(filter(2))
  expect(filter(2).getAttribute('aria-pressed')).toBe('true')
  expect(document.querySelectorAll('.topics button')).toHaveLength(2)
  await reader.click(screen.getByRole('button',{name:'检索流'}))
  expect(document.querySelectorAll('.entry-card')).toHaveLength(2)
  expect(bookmark(first.title).getAttribute('aria-pressed')).toBe('true')
  await reader.click(screen.getByRole('button',{name:'速查表总汇'}))
  expect(screen.getByRole('table',{name:first.rateTable!.caption})).toBeTruthy()
  await reader.click(screen.getByRole('link',{name:'查看完整法条'}))
  await reader.click(bookmark(first.title))
  expect(document.querySelector('.entry h2')?.textContent).toBe(second.title)
  expect(document.querySelectorAll('.topics button')).toHaveLength(1)
  await reader.click(bookmark(second.title))
  expect(localStorage.getItem(key)).toBe('[]')
  expect(screen.getByRole('status').textContent).toContain('尚未收藏')
  await reader.click(filter(0))
  expect(document.querySelectorAll('.topics button')).toHaveLength(library.length)
})

it('reviews the whole library independently of page filters and reads the selected source',async()=>{
  const user=visit('/library?mode=tables&group=ACC&q=不存在的关键词')
  await user.click(screen.getByRole('button',{name:'坑点速刷'}))
  const dialog=screen.getByRole('dialog',{name:'坑点速刷'})
  const click=(name:string)=>user.click(within(dialog).getByRole('button',{name}))
  const progress=()=>dialog.querySelector('.review-count')?.textContent
  const totalCards=reviewCards(library).length
  expect(progress()).toBe('1 / '+totalCards)
  expect(dialog.textContent).toContain('2026新法起征点与小规模优惠衔接')
  await click('上一条')
  expect(progress()).toBe(totalCards+' / '+totalCards)
  await click('下一条')
  await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
  expect(progress()).toBe('4 / '+totalCards)
  expect(dialog.querySelector('.review-redline')?.textContent).toBe('合规红线')
  expect(dialog.querySelector('p')?.textContent).toBe(library[0].complianceRedlines![0])
  await user.keyboard('{ArrowLeft}')
  expect(progress()).toBe('3 / '+totalCards)
  for(const [name,total] of [['中国税法',97],['中国会计',43],['美国',50],['欧洲跨境',28],['全部',totalCards]] as const){
    await click(name)
    expect(progress()).toBe('1 / '+total)
  }
  await click('随机一条')
  expect(progress()).not.toBe('1 / '+totalCards)
  await user.keyboard('{Control>}k{/Control}')
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  fireEvent(dialog,new Event('cancel',{cancelable:true}))
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.click(screen.getByRole('button',{name:'坑点速刷'}))
  await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}')
  expect(document.querySelector('.review-card p strong')?.textContent).toContain('无偿提供服务')
  await user.click(screen.getByRole('button',{name:'前往原词条深入阅读'}))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('article').querySelector('h2')?.textContent).toBe(library[1].title)
  expect(screen.getByLabelText<HTMLInputElement>('搜索知识库').value).toBe('')
})

it('highlights a calculation inside strong text, returns to results and switches back to the handbook',async()=>{
  const user=visit('/library')
  await user.type(screen.getByLabelText('搜索知识库'),'14.75 万元')
  const card=document.querySelector('.entry-card')!
  expect(card.querySelector('strong mark')?.textContent).toBe('14.75 万元')
  expect(card.textContent).not.toContain('**')
  await user.click(card)
  const article=screen.getByRole('article')
  expect(article.textContent).not.toContain('**')
  expect(article.querySelector('.worked-case strong mark')?.textContent).toBe('14.75 万元')
  expect([...article.querySelectorAll('.worked-case dt')].map(n=>n.textContent)).toEqual(['已知条件','演算步骤','实务结论'])
  expect(article.querySelector('.atlas-table strong')).toBeTruthy()
  await user.click(screen.getByRole('button',{name:/返回检索结果/}))
  expect(screen.getByRole('status').textContent).toContain('1 篇匹配词条')
  await user.click(screen.getByRole('button',{name:'百科目录'}))
  expect(screen.getByRole('article').querySelector('h2')?.textContent).toContain('税前扣除限额')
})

it('preserves handbook details when editing the taxonomy and redlines locally',async()=>{
  const user=visit('/studio?tab=knowledge&entry=cn-vat-2026-core')
  const chapter=await screen.findByLabelText('所属编章')
  await user.clear(chapter)
  await user.type(chapter,'本地编章')
  await user.type(screen.getByLabelText('子专题'),'测试')
  await user.type(screen.getByLabelText(/合规红线/),'{Enter}**复核事项**')
  await user.click(screen.getByRole('button',{name:'保存到本地'}))
  await user.click(screen.getByRole('link',{name:/查看词条/}))
  const article=screen.getByRole('article')
  expect(article.querySelector('.breadcrumbs')?.textContent).toContain('本地编章')
  expect(article.querySelector('.breadcrumbs')?.textContent).toContain('测试')
  expect(article.querySelector('.redline strong')?.textContent).toBe('复核事项')
  expect(article.querySelector('caption')?.textContent).toBe(library[0].rateTable!.caption)
  expect(article.querySelector('.framework')?.textContent).toContain(library[0].legalFramework!.taxpayer)
})

it('publishes a local switch to the calculation and restores baseline after reset',async()=>{
  const user=visit('/studio')
  await user.click(await screen.findByRole('switch',{name:'年终奖单独计税'}))
  await user.click(screen.getByRole('link',{name:'税收筹划'}))
  await user.click(await screen.findByRole('link',{name:'工资与年终奖'}))
  expect(await screen.findByText(/已关闭奖金单独计税/)).toBeTruthy()
  await user.click(screen.getByRole('link',{name:/本地草稿/}))
  await user.click(await screen.findByRole('button',{name:'恢复本站整理版'}))
  await user.click(screen.getByRole('link',{name:'税收筹划'}))
  await user.click(await screen.findByRole('link',{name:'工资与年终奖'}))
  expect(await screen.findByRole('slider',{name:/当前年终奖/})).toBeTruthy()
})

it('keeps a knowledge edit in the local index and prepares an issue without sending',async()=>{
  const user=visit('/studio?tab=knowledge')
  const title=await screen.findByLabelText('标题')
  await user.clear(title)
  await user.type(title,'本地词条测试')
  await user.click(screen.getByRole('button',{name:'保存到本地'}))
  const issue=screen.getByRole('link',{name:/GitHub Issue/})
  expect(issue.getAttribute('href')).toMatch(/^https:\/\/github.com\/Zibo167\/tax-atlas\/issues\/new\?/)
  await user.click(screen.getByRole('link',{name:'知识库'}))
  await user.type(screen.getByLabelText('搜索知识库'),'本地词条测试')
  expect(document.querySelectorAll('.entry-card')).toHaveLength(1)
  expect(screen.getByText('本地草稿')).toBeTruthy()
})

it('renders German and Spanish comparisons and intact US dollar amounts in the eight-column matrix',()=>{
  visit('/compare?tab=jurisdiction')
  const region=screen.getByRole('region',{name:'税制横向矩阵'})
  expect(region.tabIndex).toBe(0)
  const table=within(region).getByRole<HTMLTableElement>('table')
  expect([...table.rows[0].cells].map(c=>c.textContent)).toEqual(
    ['比较维度','中国','美国联邦','美国重点州 / 市','英国','法国','德国','西班牙'])
  expect([...table.tBodies[0].rows].map(row=>[row.cells[6].textContent,row.cells[7].textContent]))
    .toEqual(comparisons.jurisdictionMatrix.map(row=>[row.de,row.es]))
  const usColumns=[...table.tBodies[0].rows].flatMap(row=>[row.cells[2].textContent,row.cells[3].textContent]).join(' ')
  for(const amount of ['$16,100','$32,200','$290,000','$1M','$4M','$2.65M','$15M','$60,000','$7.35M','$3.076M','$3M']){
    expect(usColumns).toContain(amount)
  }
})

it('keeps all four comparison tables accessible and links the UCITS flow',async()=>{
  const user=visit('/compare')
  for(const tab of matrices){
    await user.click(screen.getByRole('link',{name:tab.name}))
    expect(screen.getAllByRole('columnheader')).toHaveLength(Object.keys(tab.fields).length)
    if(tab.id==='dta'){
      expect(screen.getAllByRole('rowheader')).toHaveLength(12)
      expect(screen.getByRole('link',{name:/UCITS/}).getAttribute('href')).toContain('us-nra-ucits')
    }
  }
  const tabs=within(screen.getByRole('navigation',{name:'对比主题'})).getAllByRole('link')
  expect(tabs).toHaveLength(5)
  await user.click(tabs[4])
  expect(screen.getByRole('link',{name:wizardTab.name}).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('heading',{name:'多国税务居民速判'})).toBeTruthy()
})

it('opens the third Home portal and indexes compliance in global search',async()=>{
  const user=visit()
  const portals=within(screen.getByRole('region',{name:'主要入口'})).getAllByRole('link')
  expect(portals).toHaveLength(3)
  expect(portals[2].getAttribute('href')).toBe('/compliance')
  expect(portals[2].querySelector('img')?.getAttribute('src')).toBe('/art/shield.svg')
  await user.click(portals[2])
  expect(await screen.findByRole('button',{name:/一键判断合规风险/})).toBeTruthy()
  expect(screen.getByRole('heading',{name:'合规风险预判'})).toBeTruthy()
  expect(screen.getByRole('link',{name:'合规预判'}).getAttribute('aria-current')).toBe('page')
  await user.keyboard('{Control>}k{/Control}')
  const dialog=screen.getByRole('dialog')
  for(const term of ['合规','风险','稽查','红线','5472','FBAR','720','3916','离境税','私卡']){
    fireEvent.change(within(dialog).getByRole('textbox'),{target:{value:term}})
    expect(dialog.querySelector('a[href="/compliance"]')?.textContent).toContain('合规风险预判')
  }
})

it('supports report library id links and resets the alias on navigation',async()=>{
  const user=visit('/library?id=us-state-wa')
  expect(screen.getByRole('article').querySelector('h2')?.textContent).toBe(library.find(e=>e.id==='us-state-wa')!.title)
  await user.click(screen.getByRole('button',{name:/下一章/}))
  expect(screen.getByRole('article').querySelector('h2')?.textContent).toBe(library.find(e=>e.id==='us-state-de')!.title)
})

it('features the smart diagnostic on the home page and as the first of six Chinese tools',async()=>{
  const user=visit()
  const portalStats=screen.getByRole('link',{name:/财税专业知识库/}).textContent
  for(const count of coverageStats) expect(portalStats).toContain(count)
  for(const hint of ['法定 18 税种 100% 独立成章','美国联邦全税种 + 7 重点州（CA/NY/TX/FL/WA/DE/NV）','英・法・德・西个人全税种与跨境协定']){
    expect(screen.getByText(hint)).toBeTruthy()
  }
  expect(screen.getByRole('contentinfo').textContent).toContain('所有数据、法条整理与判断仅供学习研究参考，实务落地必须经执业税务师、注册会计师或税法律师独立判断，绝不可直接作为合规准绳。')
  expect(screen.getByText(/6 项个税及小微优惠/)).toBeTruthy()
  const shortcut=screen.getByRole('link',{name:'智能综合评估'})
  const portal=screen.getByRole('link',{name:/税收筹划计算器.*智能综合评估/})
  expect(portal.textContent).toContain('12 个计算器')
  for(const link of [shortcut,portal]) expect(link.getAttribute('href')).toBe('/planners?tool=cn-smart-diagnostic')
  await user.click(portal)
  await screen.findByRole('heading',{name:'智能综合评估'})
  const tools=()=>within(screen.getByRole('navigation',{name:'选择计算工具'})).getAllByRole('link')
  expect(Object.keys(plannerNames).filter(id=>id!=='cn-owner-company')).toHaveLength(11)
  expect(Object.keys(plannerNames)).toHaveLength(12)
  expect(screen.getByText(/12 个计算器均在浏览器本地运行/)).toBeTruthy()
  for(const count of coverageStats) expect(screen.getByRole('link',{name:count})).toBeTruthy()
  expect(tools()).toHaveLength(7)
  expect(tools()[0].getAttribute('aria-current')).toBe('page')
  await user.click(screen.getByRole('link',{name:/美国投资专项/}))
  await screen.findByRole('heading',{name:'联邦与州投资税'})
  expect(tools()).toHaveLength(5)
  expect(tools()[4].getAttribute('href')).toBe('/planners?tool=us-equity-comp')
  await user.click(screen.getByRole('link',{name:/中国个人全覆盖/}))
  expect(await screen.findByRole('heading',{name:'智能综合评估'})).toBeTruthy()
})

it('previews residency tests and counts physical F-1 days separately from the SPT',async()=>{
  const user=visit('/compare?tab=wizard')
  expect(document.title).toContain(wizardTab.name)
  const days=(label:string,value:number)=>fireEvent.change(screen.getByLabelText(label),{target:{value}})
  days('中国停留天数',182)
  expect(screen.getByText('中国非居民')).toBeTruthy()
  await user.click(screen.getByLabelText('中国有住所'))
  expect(screen.getByText('中国居民')).toBeTruthy()
  await user.click(screen.getByLabelText('中国有住所'))
  days('中国停留天数',183)
  expect(screen.getByText(/6 年规则/)).toBeTruthy()
  days('美国当年停留天数',118)
  days('美国去年停留天数',150)
  days('美国前年停留天数',89)
  expect(screen.getByText('NRA · 美国非居民')).toBeTruthy()
  days('美国前年停留天数',90)
  expect(screen.getByText('SPT 加权 183 天')).toBeTruthy()
  expect(screen.getByText('RA · 美国居民')).toBeTruthy()
  await user.click(screen.getByLabelText(/F-1 前 5 年豁免/))
  expect(screen.getByText('NRA · 美国非居民')).toBeTruthy()
  days('美国当年停留天数',182)
  expect(screen.queryByRole('alert')).toBeNull()
  days('美国当年停留天数',183)
  expect(screen.getByRole('alert').textContent).toContain('IRC §871(a)(2) 美股资本利得 30% 风险')
  days('英国停留天数',183)
  expect(screen.getByText('英国居民')).toBeTruthy()
  await user.click(screen.getByLabelText(/10 年非居民/))
  expect(screen.getByText(/4 年 FIG/)).toBeTruthy()
  expect(localStorage.length).toBe(0)
})

it('updates all four withholding rows, eligibility checks and related resources when the route changes',async()=>{
  const user=visit('/compare?tab=wizard')
  const cells=(name:string)=>within(screen.getByRole('rowheader',{name}).closest('tr')!)
    .getAllByRole('cell').map(c=>c.textContent)
  const choose=(name:string,value:string)=>user.selectOptions(screen.getByRole('combobox',{name}),value)
  expect(cells('股息')).toEqual(['30%','10%','20 个百分点'])
  expect(cells('设备特许权使用费')).toEqual(['30%','7%','23 个百分点'])
  await user.click(screen.getByRole('checkbox',{name:/W-8BEN/}))
  await choose('收款方居民国','UK')
  await choose('主体与持股比例','corp80Plus')
  expect(cells('股息')).toEqual(['30%','0%','30 个百分点'])
  expect(screen.getAllByRole('checkbox',{name:/LOB/,checked:false}).length).toBeGreaterThan(0)
  await choose('收款方居民国','ES')
  expect(screen.getByRole('option',{name:'西班牙',selected:true})).toBeTruthy()
  expect(cells('股息')[1]).toBe('0%')
  await choose('收款方居民国','IE')
  expect(cells('股息')[1]).toBe('5%')
  expect(screen.getByRole('link',{name:'相关百科词条'}).getAttribute('href')).toBe('/library?entry=eu-us-ireland-ucits')
  expect(screen.getByRole('link',{name:'NRA 计算器'}).getAttribute('href')).toBe('/planners?tool=us-nra-ucits')
  await choose('所得来源国','CN')
  await choose('收款方居民国','UK')
  await choose('主体与持股比例','corp25Plus')
  expect(cells('股息')).toEqual(['10%','5%','5 个百分点'])
  expect(cells('利息')).toEqual(['10%','10%','持平'])
  expect(cells('特许权使用费')).toEqual(['10%','10%','持平'])
  expect(cells('设备特许权使用费')).toEqual(['10%','6%','4 个百分点'])
  expect(screen.getByRole('checkbox',{name:/受益所有人/})).toBeTruthy()
  await choose('收款方居民国','DE')
  expect(screen.getByRole('option',{name:'德国',selected:true})).toBeTruthy()
  expect(cells('设备特许权使用费')[1]).toBe('6%')
  await choose('收款方居民国','ES')
  expect(cells('设备特许权使用费')[1]).toBe('10%')
  expect(screen.getByRole('checkbox',{name:/365/})).toBeTruthy()
  await choose('收款方居民国','US')
  await choose('所得来源国','US')
  expect(screen.getByLabelText<HTMLSelectElement>('收款方居民国').value).toBe('CN')
  expect(screen.getByRole('checkbox',{name:/W-8BEN/,checked:false})).toBeTruthy()
})

const metric=(label:string)=>screen.getByText(label,{selector:'dt'}).nextElementSibling!.textContent

const editField=(label:RegExp|string,value:string|number)=>
  fireEvent.change(screen.getByLabelText(label),{target:{value:String(value)}})

it('T01 T02 T04 T06 · 所属期选择、单月和单季实填、出租不动产与过期阻断',async()=>{
  visit('/planners?tool=cn-entity-switch')
  await screen.findByLabelText('申报周期与测算范围')
  editField('申报周期与测算范围','monthly')
  editField('增值税所属年度',2025)
  editField('所属期',12)
  editField(/当月不含税销售额/,100000)
  expect(metric('当期代收增值税')).toBe('¥0.00')
  editField('增值税所属年度',2026)
  editField('所属期',1)
  expect(metric('当期代收增值税')).toBe('¥1,000.00')
  editField('申报周期与测算范围','quarterly')
  editField(/当季不含税销售额/,299999)
  expect(metric('当期代收增值税')).toBe('¥0.00')
  editField(/当季不含税销售额/,300001)
  expect(metric('当期代收增值税')).toBe('¥3,000.01')
  editField(/当季不含税销售额/,350000)
  editField('交易类型','real_estate_rental')
  expect(screen.getByRole('alert').textContent).toContain('出租不动产超出本工具范围')
  expect(screen.queryByText('当期代收增值税')).toBeNull()
  editField('交易类型','ordinary_taxable_goods')
  expect(metric('当期代收增值税')).toBe('¥3,500.00')
  editField('增值税所属年度',2028)
  expect(screen.getByRole('alert').textContent).toContain('请复核')
  expect(screen.queryByText('当期代收增值税')).toBeNull()
})

it('T03 T05 · 默认 2026 无开关，经营身份四季均分及旺季重算',async()=>{
  visit('/planners?tool=cn-entity-switch')
  expect((await screen.findByLabelText<HTMLSelectElement>('增值税所属年度')).value).toBe('2026')
  expect(screen.queryByRole('checkbox',{name:/起征点|新法/})).toBeNull()
  editField(/^全年不含税销售额元$/,1200000)
  expect(metric('经营主体代收增值税')).toBe('¥12,000.00')
  expect(metric('经营主体附加税费')).toBe('¥420.00')
  expect(metric('个体户净到手')).toBe('¥931,428.50')
  const region=screen.getByRole('region',{name:'分季增值税估算'})
  expect(within(region).getAllByText('¥3,000.00')).toHaveLength(4)
  editField('增值税所属年度',2025)
  expect(metric('经营主体代收增值税')).toBe('¥0.00')
  expect(metric('个体户净到手')).toBe('¥931,775.00')
  editField('增值税所属年度',2026)
  editField(/^全年不含税销售额元$/,600000)
  editField(/^最高季度收入占比%$/,50)
  expect(metric('经营主体代收增值税')).toBe('¥3,000.00')
  expect(within(region).getAllByText('¥3,000.00')).toHaveLength(1)
  editField('交易类型','land_use_transfer')
  expect(screen.queryByText('经营主体代收增值税')).toBeNull()
  expect(screen.getByRole('alert').textContent).toContain('转让土地使用权')
})

it('T03 T06 · 智能评估报告显示代收与附加，特殊交易不沿用旧额',async()=>{
  const user=visit('/planners?tool=cn-smart-diagnostic')
  await user.click(await screen.findByRole('button',{name:/主业\+独立副业/}))
  editField(/副业或独立经营年收入/,1200000)
  await user.click(screen.getByRole('button',{name:'查看税额明细与现金流口径'}))
  const summary='全年代收增值税 ¥12,000，附加税费 ¥420'
  expect(document.querySelector('#smart-tax-details')?.textContent).toContain(summary)
  expect(document.querySelector('.report-footer')?.textContent).toContain('2026年第10号')
  await user.click(screen.getByRole('button',{name:'复制 Markdown 摘要'}))
  await screen.findByRole('button',{name:'已复制'})
  expect(await navigator.clipboard.readText()).toContain(summary)
  editField('经营交易类型','real_estate_rental')
  expect(document.body.textContent).toContain('出租不动产超出本工具范围')
  expect(document.querySelector('#smart-tax-details')?.textContent).not.toContain('全年代收增值税')
})

it.each(['entry','id'])('T03 · /library?%s=cn-vat-2026-core 保留两种词条链接',async key=>{
  visit('/library?'+key+'=cn-vat-2026-core')
  const article=await screen.findByRole('article')
  expect(article.textContent).toContain('达到即全额计税')
  expect(article.textContent).toContain('单季恰好30万元应计3,000元')
  expect(article.textContent).toContain('2023–2025年')
  expect(article.querySelector('a[href*="c5247434"]')).toBeTruthy()
  expect(article.querySelector('a[href*="c5237365"]')).toBeTruthy()
})

it.each(['/compare?tab=vat','/studio?group=smallScaleVat','/studio?tab=expiry'])(
  'T03 · %s 一致列出 2026 年临界值与衔接公告',async path=>{
    visit(path)
    await waitFor(()=>expect(document.body.textContent).toContain('达到即全额计税'))
    expect(document.body.textContent).toContain('转让土地使用权')
    expect(document.querySelector('a[href*="c5247434"]')).toBeTruthy()
  })

it.each(['entry','id'])('T07 · /library?%s=cn-iit-bonus-equity 人数 30、31 及异常，不推断完整资格',async key=>{
  const user=visit('/library?'+key+'=cn-iit-bonus-equity')
  const article=await screen.findByRole('article')
  const result=()=>within(article).getByRole('status').textContent
  expect(article.textContent).toContain('激励对象累计人数占最近 6 个月在职职工平均人数的比例不超过 30%')
  expect(article.textContent).not.toMatch(/递延神政|稳赚税率差|单一员工占比/)
  expect(result()).toContain('暂不能判断')
  const average='最近 6 个月平均在职人数', count='累计激励人数'
  editField(average,100)
  editField(count,30)
  expect(result()).toBe('人数条件通过，仍需核对其他条件。')
  await user.click(within(article).getByRole('checkbox',{name:/审议批准/}))
  expect(result()).not.toContain('符合资格')
  editField(count,31)
  expect(result()).toContain('人数条件不通过')
  editField(count,30)
  editField(average,'99.999999999999999')
  expect(result()).toContain('人数条件不通过')
  for(const invalid of ['','0','-1','NaN','Infinity','1e12','一百']){
    editField(average,invalid)
    expect(result()).toContain('暂不能判断')
    expect(result()).not.toContain('符合资格')
  }
  editField(average,100)
  for(const invalid of ['','0','-1','30.1','abc','Infinity']){
    editField(count,invalid)
    expect(result()).toContain('暂不能判断')
    expect(result()).not.toContain('符合资格')
  }
  expect(article.textContent).toMatch(/行权不超过 10 年.*限制性股票.*解禁后持有满 1 年.*奖励行业限制.*递延备案/)
  expect(localStorage.length).toBe(0)
})

it('T08 · 国内法双居民时暂停个人建议，查表与清单独立，解除和重新触发即时更新',async()=>{
  visit('/compare?tab=wizard')
  const warning=await screen.findByRole('alert')
  for(const fact of ['中美居民身份冲突','190 天','120 天','185 天','公民','绿卡','可排除天数','第四条第二款','主管当局协商','受益所有人','暂停个人']){
    expect(warning.textContent).toContain(fact)
  }
  expect(warning.textContent).not.toMatch(/10%|提交.*W-8BEN|W-9/)
  const lookup=screen.getByRole('region',{name:'双边协定预提税速查'})
  expect(within(lookup).getAllByText('独立查表示例，未带入上方身份')).toHaveLength(2)
  for(const selector of ['.wizard-rates','.wizard-checks']){
    const element=lookup.querySelector(selector)!
    const block=selector==='.wizard-rates'?element.parentElement!:element
    expect(block.previousElementSibling?.textContent).toBe('独立查表示例，未带入上方身份')
  }
  expect(lookup.textContent).not.toMatch(/提交.*W-8BEN|凭 W-8BEN|你.*10%/)
  editField('美国当年停留天数',30)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('SPT 加权 95 天')).toBeTruthy()
  expect(screen.getByText(/未同时触发/)).toBeTruthy()
  expect(document.body.textContent).not.toContain('暂停个人')
  editField('美国当年停留天数',120)
  expect(screen.getByRole('alert').textContent).toContain('185 天')
  editField('中国停留天数',182)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('中国非居民')).toBeTruthy()
})

it('T12 · 美国投资税单身 60000 工资与 10000 普通长期净利得，联邦税 667.50',async()=>{
  visit('/planners?tool=us-invest-tax')
  expect((await screen.findByLabelText<HTMLSelectElement>('联邦申报身份')).value).toBe('single')
  editField(/工资等普通收入/,60000)
  editField(/短期净利得/,0)
  editField(/长期净利得/,10000)
  expect(metric('普通应税所得')).toBe('$43,900.00')
  expect(metric('长期利得与合格股息税')).toBe('$667.50')
  expect(document.body.textContent).toContain('标准扣除 $16,100.00')
  expect(document.body.textContent).toContain('0% 档计入 $5,550.00，15% 档计入 $4,450.00')
})

it('links the equity chapter both ways and keeps local scenarios across the three modes',async()=>{
  const user=visit('/library?entry=us-fed-equity-comp')
  await user.click(within(screen.getByRole('article')).getByRole('link',{name:'美国股权激励测算器'}))
  await screen.findByRole('heading',{name:'美国股权激励测算器'})
  expect(document.title).toContain('美国股权激励测算器')
  fireEvent.change(screen.getByLabelText(/RSU 归属总市值/),{target:{value:100000}})
  expect(metric('预计补税缺口')).toBe('$17,220.25')
  fireEvent.change(screen.getByLabelText(/已另扣税额/),{target:{value:10020}})
  expect(metric('预计补税缺口')).toBe('$7,200.25')
  fireEvent.change(screen.getByLabelText(/已另扣税额/),{target:{value:0}})
  await user.selectOptions(screen.getByLabelText('税务居民所在地'),'WA')
  expect(metric('预计补税缺口')).toBe('$7,920.25')
  await user.click(screen.getByRole('button',{name:/ISO 行权/}))
  expect(screen.getByRole('link',{name:/规则版本/}).getAttribute('href')).toContain('group=federal.amt')
  expect(metric('最大安全股数')).toBe('1,097 股')
  expect(metric('最大安全价差')).toBe('$32,923.07')
  expect(metric('额外 AMT')).toBe('$7,040.00')
  await user.click(screen.getByRole('button',{name:'按最大安全股数试算'}))
  expect(metric('额外 AMT')).toBe('$0.00')
  fireEvent.change(screen.getByLabelText(/ISO 行权股数/),{target:{value:1098}})
  expect(metric('额外 AMT')).toBe('$4.40')
  await user.click(screen.getByRole('button',{name:/ESPP 处置/}))
  expect(metric('联邦税差额')).toBe('$560.00')
  const table=within(screen.getByRole('table',{name:'ESPP 处置税负明细'}))
  expect(table.getByRole('row',{name:/普通所得 \$5,200.00 \$1,200.00/})).toBeTruthy()
  await user.click(screen.getByLabelText(/启用 Lookback/))
  expect(metric('每股买入成本')).toBe('$51.00')
  await user.click(screen.getByRole('button',{name:/RSU 归属/}))
  expect(metric('预计补税缺口')).toBe('$7,920.25')
  await user.click(screen.getByRole('link',{name:'美国股权激励税务全解'}))
  expect(screen.getByRole('article').textContent).toContain('美国股权激励税务全解')
  expect(localStorage.length).toBe(0)
})

it('applies US Studio rates live, including cross-tab edits and reset without losing inputs',async()=>{
  const user=visit('/studio?tab=rules&region=us')
  const edit=(name:RegExp,value:number)=>fireEvent.change(screen.getByRole('spinbutton',{name}),{target:{value}})
  await user.click(await screen.findByRole('button',{name:/股权激励 RSU/}))
  edit(/rsuSupplementalRate/,0.25)
  edit(/esppMaxDiscountRate/,0.1)
  await user.click(screen.getByRole('button',{name:/替代性最低税 AMT/}))
  edit(/federal.amt.rate26/,1.5)
  expect(screen.getByRole('alert').textContent).toContain('未应用')
  edit(/federal.amt.rate26/,0.25)
  await user.click(screen.getByRole('link',{name:'美国股权激励测算器'}))
  await screen.findByText('最大安全股数')
  expect(metric('额外 AMT')).toBe('$5,541.00')
  await user.click(screen.getByRole('button',{name:/ESPP 处置/}))
  expect(metric('每股买入成本')).toBe('$36.00')
  await user.click(screen.getByRole('button',{name:/RSU 归属/}))
  fireEvent.change(screen.getByLabelText(/RSU 归属总市值/),{target:{value:100000}})
  expect(metric('联邦补充工资预扣')).toBe('$25,000.00')
  const key='taxatlas:studio:v1'
  localStorage.removeItem(key)
  fireEvent(window,new StorageEvent('storage',{key}))
  expect(metric('联邦补充工资预扣')).toBe('$22,000.00')
  await user.click(screen.getByRole('button',{name:/ISO 行权/}))
  expect(metric('额外 AMT')).toBe('$7,040.00')
  await user.click(screen.getByRole('button',{name:/ESPP 处置/}))
  expect(metric('每股买入成本')).toBe('$34.00')
  await user.click(screen.getByRole('link',{name:/规则版本/}))
  expect(await screen.findByRole('heading',{name:/股权激励 RSU/})).toBeTruthy()
})

it('finds equity and residency tools by their English abbreviations', async()=>{
  const user=visit()
  const input=screen.getByRole('textbox',{name:'全站搜索'})
  await user.type(input,'RSU')
  expect(screen.getByRole('link',{name:/美国股权激励测算器/}).getAttribute('href')).toBe('/planners?tool=us-equity-comp')
  await user.clear(input)
  await user.type(input,'SPT')
  await user.click(screen.getByRole('link',{name:/跨境居民与协定速判向导/}))
  expect(screen.getByRole('heading',{name:'双边协定预提税速查'})).toBeTruthy()
})

it.each([
  ['ca','CA'], ['ny-nyc','NYC'], ['wa','WA'], ['fl','FL'], ['tx','TX'], ['de','DE'], ['nv','NV'],
])('opens the investment planner with the correct location from us-state-%s',async(slug,state)=>{
  const user=visit('/library?entry=us-state-'+slug)
  const link=within(screen.getByRole('article')).getByRole('link',{name:'联邦与州投资税'})
  expect(link.getAttribute('href')).toBe('/planners?tool=us-invest-tax&state='+state)
  await user.click(link)
  const location=await screen.findByLabelText<HTMLSelectElement>('税务居民所在地')
  expect(location.value).toBe(state)
  expect([...location.options].map(o=>o.value).sort()).toEqual(['CA','DE','FL','NV','NY','NYC','TX','WA'])
  expect(screen.getByText(state+' 合计税负')).toBeTruthy()
})

it('itemizes NY recapture only when due and keeps NYC tax separate',async()=>{
  const user=visit('/planners?tool=us-invest-tax&state=NY')
  const label='纽约州高收入回补（Benefit Recapture）'
  expect((await screen.findByText(label)).nextElementSibling?.textContent).toBe('$2,614.55')
  expect(screen.getByText('市税').nextElementSibling?.textContent).toBe('$0.00')
  await user.selectOptions(screen.getByLabelText(/税务居民所在地/),'NYC')
  expect(screen.getByText(label).nextElementSibling?.textContent).toBe('$2,614.55')
  expect(screen.getByText('市税').nextElementSibling?.textContent).toBe('$11,193.09')
  await user.clear(screen.getByLabelText(/长期净利得/))
  await user.clear(screen.getByLabelText(/短期净利得/))
  expect(screen.queryByText(label)).toBeNull()
  await user.selectOptions(screen.getByLabelText(/联邦申报身份/),'hoh')
  expect(screen.getByRole('link',{name:/IRS Rev. Proc. 2025-32/})).toBeTruthy()
})

it('switches the default diagnostic through five presets and links its car and housing guidance both ways',async()=>{
  const user=visit('/planners')
  await screen.findByRole('heading',{name:'智能综合评估'})
  const presets=['职场新人 · 12万租房','双薪中产 · 32万有房贷有娃','主业+独立副业 · 20万+35万','高薪顾问/老板 · 80万配车办公','超高收入 · 180万+测公司买房']
  const tiers=['基础减免层','中产优化层','高收入架构层','高收入架构层','超高收入顶层规划']
  expect(document.body.textContent).toContain(tiers[1])
  for(const [i,name] of presets.entries()){
    await user.click(screen.getByRole('button',{name}))
    expect(document.body.textContent).toContain(tiers[i])
    if(i===0){
      expect(document.body.textContent).toContain('不建议盲存')
      expect(document.body.textContent).toContain('严禁把劳动关系伪装成个体户')
    }
  }
  expect(document.body.textContent).toContain('5 年持有与退出压力测试')
  expect(document.body.textContent).toContain('财税〔2008〕83号')
  const chapter='cn-iit-company-car-house-planning'
  const link=screen.getAllByRole('link').find(a=>a.getAttribute('href')==='/library?entry='+chapter)!
  await user.click(link)
  const article=within(screen.getByRole('article'))
  expect(article.getByRole('heading',{name:library.find(e=>e.id===chapter)!.title})).toBeTruthy()
  await user.click(article.getByRole('link',{name:/智能综合评估/}))
  expect(await screen.findByRole('heading',{name:'智能综合评估'})).toBeTruthy()
})

it('prints or copies only the current diagnostic, including a restored session scenario',async()=>{
  const print=vi.spyOn(window,'print').mockImplementation(()=>{})
  const user=visit('/planners')
  const pin=await screen.findByRole('button',{name:'暂存当前快照'})
  await user.click(pin)
  await user.click(screen.getByRole('button',{name:/超高收入 ·/}))
  await user.click(pin)
  await user.click(screen.getByRole('button',{name:'打印 / 导出 PDF 报告'}))
  expect(print).toHaveBeenCalledTimes(1)
  expect(document.querySelector('.report-header')?.textContent).toContain('CN-2026.2')
  expect(document.querySelectorAll('.report-table tbody tr')).toHaveLength(4)
  await user.click(screen.getByRole('button',{name:'恢复快照 1'}))
  expect(screen.getByRole<HTMLInputElement>('spinbutton',{name:/税前年薪/}).value).toBe('240000')
  await user.click(screen.getByRole('button',{name:'复制 Markdown 摘要'}))
  expect(await screen.findByRole('button',{name:'已复制'})).toBeTruthy()
  const text=await navigator.clipboard.readText()
  expect(text).toContain('家庭合并测算')
  expect(text).toContain(document.querySelectorAll('.metrics dd')[2].textContent)
  expect(text).not.toContain('模拟购房')
  expect(text).not.toContain('快照')
  expect(localStorage.length).toBe(0)
})

it('offers a selectable report when the clipboard permission is denied',async()=>{
  const user=visit('/planners')
  vi.spyOn(navigator.clipboard,'writeText').mockRejectedValue(new Error('denied'))
  await user.click(await screen.findByRole('button',{name:'复制 Markdown 摘要'}))
  const text=await screen.findByRole<HTMLTextAreaElement>('textbox',{name:/请手动复制/})
  expect(text.value).toContain('个人合法税收筹划评估报告')
  expect(text.selectionEnd).toBe(text.value.length)
  await user.click(screen.getByRole('button',{name:'关闭手动复制'}))
  expect(screen.queryByText('已复制')).toBeNull()
})

it('recalculates the diagnostic with a local health insurance cap and resets to official results',async()=>{
  const user=visit('/planners')
  async function savings(){
    const label=await screen.findByText('预计合法节税',{selector:'dt'})
    return label.nextElementSibling!.textContent
  }
  const initial=await savings()
  await user.click(screen.getByRole('link',{name:/规则版本/}))
  await user.click(await screen.findByRole('button',{name:'智能综合评估'}))
  const cap=screen.getByRole('spinbutton',{name:/smartPlanning\.taxAdvHealthInsuranceAnnualCap/})
  await user.clear(cap)
  await user.type(cap,'1200')
  await user.click(screen.getByRole('link',{name:'税收筹划'}))
  expect(await savings()).not.toBe(initial)
  await user.click(screen.getByRole('link',{name:/本地草稿/}))
  await user.click(await screen.findByRole('button',{name:'恢复本站整理版'}))
  await user.click(screen.getByRole('link',{name:'税收筹划'}))
  expect(await savings()).toBe(initial)
})

it('lets users expand business expenses, separate lease income and change the exit assumptions',async()=>{
  const user=visit('/planners')
  const group=()=>screen.getByRole('button',{name:'高收入经营与车房支出'})
  await screen.findByRole('button',{name:'高收入经营与车房支出'})
  expect(group().getAttribute('aria-expanded')).toBe('false')
  await user.click(group())
  expect(screen.getByRole('spinbutton',{name:/模拟购房总价/})).toBeTruthy()
  await user.click(group())
  await user.click(screen.getByRole('button',{name:/超高收入 ·/}))
  expect(group().getAttribute('aria-expanded')).toBe('true')
  await user.selectOptions(screen.getByRole('combobox',{name:/用车方式/}),'privateCarForBusiness')
  const lease=screen.getByRole('spinbutton',{name:/其中合同年租金/})
  await user.clear(lease)
  await user.type(lease,'36000')
  const car=screen.getByRole('row',{name:/个人车租个税/})
  expect(car.textContent).toContain('¥5,280')
  const tax=()=>screen.getByRole('row',{name:/转让所得税/}).textContent
  const original=tax()
  await user.click(screen.getByRole('checkbox',{name:/家庭唯一生活用房/}))
  expect(tax()).not.toBe(original)
  await user.clear(screen.getByRole('spinbutton',{name:/模拟购房总价/}))
  expect(screen.queryByRole('heading',{name:/持有与退出压力测试/})).toBeNull()
  expect(localStorage.length).toBe(0)
})

it.each(Object.entries(plannerNames))('renders %s preset results, chart and compliance notes', async(id, title)=>{
  const user=visit('/planners?tool='+id)
  await screen.findByRole('heading',{name:title})
  await screen.findByText(id==='cn-smart-diagnostic'?'车/房公司化合规账本':'合规防坑盾与法条依据')
  const buttons=document.querySelectorAll('.presets button')
  expect(buttons.length).toBeGreaterThan(1)
  await user.click(buttons[1])
  await waitFor(()=>expect(document.querySelectorAll('.metrics dd')).toHaveLength(4))
  expect(document.querySelector('.tool-chart')).toBeTruthy()
  expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined/)
  expect(localStorage.length).toBe(0)
})

it('keeps 2026 housing tax as the baseline when comparing the 2025 VAT rate',async()=>{
  const user=visit('/planners?tool=cn-property-invest')
  await user.click(await screen.findByRole('button',{name:'二手房转让'}))
  const compare=screen.getByRole('checkbox',{name:'对比 2025 旧口径（5%）'})
  const vat=()=>screen.getByText('卖方增值税').nextElementSibling!.textContent
  expect(vat()).toBe('¥75,728.16')
  expect(screen.queryByText('2025 旧口径对照')).toBeNull()
  await user.click(compare)
  expect(screen.getByText('2025 旧口径对照').parentElement!.textContent).toContain('¥123,809.52')
  expect(vat()).toBe('¥75,728.16')
  await user.click(compare)
  expect(screen.queryByText('2025 旧口径对照')).toBeNull()
  await user.click(screen.getByRole('button',{name:'持有三年'}))
  await user.click(compare)
  expect(vat()).toBe('¥0.00')
  expect(screen.getByText(/两种口径均免征增值税/)).toBeTruthy()
  expect(localStorage.length).toBe(0)
})

it('routes directly to foreign tax credits from the matching article',async()=>{
  const user=visit('/library?entry=cn-iit-foreign-ftc')
  await user.click(within(screen.getByRole('article')).getByRole('link',{name:/财产与投资/}))
  expect(await screen.findByText('境外股票与股息')).toBeTruthy()
})
