// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { cleanup, configure, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { DataProvider } from './data'
import { searchLibrary } from './libraryIndex'
import { library, sources } from './studioModel'
import { chinaTaxCoverage, statutoryTaxes } from './libraryModules'
import { matrices, plannerNames } from './catalog'

beforeAll(()=>{
  // jsdom lacks these layout and native dialog APIs.
  configure({asyncUtilTimeout:5000})
  const environment = Reflect.get(globalThis, 'jsdom')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:environment.window.localStorage})
  HTMLElement.prototype.getBoundingClientRect=()=>new DOMRect(0,0,480,300)
  vi.stubGlobal('scrollTo',vi.fn())
  vi.stubGlobal('ResizeObserver',class {observe(){} unobserve(){} disconnect(){}})
  HTMLElement.prototype.scrollIntoView=vi.fn()
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  HTMLDialogElement.prototype.close=function(){this.open=false}
})
afterEach(()=>{
  cleanup()
  localStorage.clear()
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
})

it('opens the complete handbook with a navigable table of contents for the active article',async()=>{
  const user=visit('/library')
  expect(library).toHaveLength(72)
  expect(sources).toHaveLength(34)
  expect(statutoryTaxes).toHaveLength(18)
  expect(chinaTaxCoverage(library)).toBe('18/18')
  expect(chinaTaxCoverage(library.filter(e=>!e.taxType.startsWith('增值税')))).toBe('17/18')
  const tree=screen.getByRole('navigation',{name:'章节目录'})
  expect([...tree.querySelectorAll('.volume>summary small')].map(n=>n.textContent)).toEqual(['32 篇','15 篇','15 篇','10 篇'])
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
  expect(document.querySelectorAll('.entry-card')).toHaveLength(72)
  await user.selectOptions(screen.getByLabelText('司法辖区'),'ACC')
  expect(document.querySelectorAll('.entry-card')).toHaveLength(15)
  await user.selectOptions(screen.getByLabelText('内容性质'),'会计分录')
  expect(document.querySelectorAll('.entry-card')).toHaveLength(library.filter(e=>e.domain==='accounting'&&(e.journalEntries?.length||e.category==='会计分录')).length)
  await user.click(screen.getByRole('button',{name:/企业会计准则第14号/}))
  const article=within(screen.getByRole('article'))
  expect(article.getAllByText('贷').length).toBeGreaterThan(0)
  expect(article.getAllByText('借').length).toBeGreaterThan(0)
  expect(article.getByText('差异与调整')).toBeTruthy()
  expect(article.queryByRole('link',{name:'构成要素'})).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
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
  expect(await screen.findByText(/已关闭奖金单独计税/)).toBeTruthy()
  await user.click(screen.getByRole('link',{name:/本地草稿/}))
  await user.click(await screen.findByRole('button',{name:'恢复官方基线'}))
  await user.click(screen.getByRole('link',{name:'税收筹划'}))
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

it('keeps all four comparison tables accessible and links the UCITS flow',async()=>{
  const user=visit('/compare')
  for(const tab of matrices){
    await user.click(screen.getByRole('link',{name:tab.name}))
    expect(screen.getAllByRole('columnheader')).toHaveLength(Object.keys(tab.fields).length)
    if(tab.id==='dta') expect(screen.getByRole('link',{name:/UCITS/}).getAttribute('href')).toContain('us-nra-ucits')
  }
})

it.each(Object.entries(plannerNames))('renders %s preset results, chart and compliance notes', async(id, title)=>{
  const user=visit('/planners?tool='+id)
  await screen.findByRole('heading',{name:title})
  await screen.findByText('合规防坑盾与法条依据')
  const buttons=document.querySelectorAll('.presets button')
  expect(buttons.length).toBeGreaterThan(1)
  await user.click(buttons[1])
  await waitFor(()=>expect(document.querySelectorAll('.metrics dd')).toHaveLength(4))
  expect(document.querySelector('.tool-chart')).toBeTruthy()
  expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined/)
  expect(localStorage.length).toBe(0)
})

it('routes directly to foreign tax credits from the matching article',async()=>{
  const user=visit('/library?entry=cn-iit-foreign-ftc')
  await user.click(within(screen.getByRole('article')).getByRole('link',{name:/财产与投资/}))
  expect(await screen.findByText('境外股票与股息')).toBeTruthy()
})
