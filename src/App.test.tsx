// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { cleanup, configure, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { DataProvider } from './data'
import { searchLibrary } from './libraryIndex'
import { library } from './studioModel'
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
  ['2023年第30号','cn-iit-comprehensive'],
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
  await user.click(within(dialog).getByText(/年终奖盲区/))
  expect(document.querySelector('article mark')?.textContent).toBe('2023年第30号')
  await user.click(within(screen.getByRole('dialog')).getByRole('link',{name:/工资与年终奖/}))
  expect(await screen.findByText('建议年终奖')).toBeTruthy()
})

it('filters by jurisdiction, displays both journal sides and tax adjustments',async()=>{
  const user=visit('/library')
  await user.click(screen.getByRole('button',{name:/T1 中国会计/}))
  const articles=document.querySelectorAll('.entry-card')
  expect(articles).toHaveLength(library.filter(e=>e.domain==='accounting').length)
  await user.click(articles[0])
  const dialog=within(screen.getByRole('dialog'))
  expect(dialog.getAllByText('贷').length).toBeGreaterThan(0)
  expect(dialog.getAllByText('借').length).toBeGreaterThan(0)
  expect(dialog.getByText('差异与调整')).toBeTruthy()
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
  await user.click(within(screen.getByRole('dialog')).getByRole('link',{name:/财产与投资/}))
  expect(await screen.findByText('境外股票与股息')).toBeTruthy()
})
