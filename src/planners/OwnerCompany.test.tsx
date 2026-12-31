// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { cleanup, configure, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { DataProvider } from '../data'
import * as model from '../studioModel'
import { discover } from '../discovery'
import { ownerRules } from '../ownerPolicy'
import { ownerSlot } from './ownerReport'
import { plannerKey } from './usePlannerDraft'
import { smartPresets } from './smartPresets'
import type { Field } from '../engines/cnOwnerCompanyEngine'

// Load the real lazy route and its chart dependencies during collection, outside timed interactions.
import '../Planners'
import './China'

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
  vi.useRealTimers()
  delete document.documentElement.dataset.theme
})
function visit(route='/'){
  return render(<MemoryRouter initialEntries={[route]}><DataProvider><App/></DataProvider></MemoryRouter>)
}


const change = (el:HTMLElement,value:string) => fireEvent.change(el,{target:{value}})
const button = (name:string) => screen.getByRole('button',{name})
const link = (name:string) => screen.getByRole('link',{name})
const scope = (name:string) => fireEvent.click(within(screen.getByRole('group',{name:'切换范围'})).getByRole('button',{name}))


const path='/planners?tool=cn-owner-company'
const key=plannerKey('cn-owner-company',model.baseline.cn)+':'+ownerSlot
const input=(id:Field)=>document.getElementById('owner-'+id) as HTMLInputElement
const edit=(id:Field,value:string)=>change(input(id),value)
const cell=(line:string,idx=2)=>document.querySelectorAll('[data-line="'+line+'"] td')[idx]
const amount=(line:string,idx=2)=>cell(line,idx).firstChild?.textContent
const table=()=>document.querySelector('.owner-table')?.textContent
async function loadOwner(){
  visit(path)
  await screen.findByText('四方案对照',{exact:false})
}

it.each(['personal','business'])('V13 opens the same four real scenarios from %s',async audience=>{
  visit('/'+audience)
  fireEvent.click(document.querySelector('.task-links a[href*="cn-owner-company"]')!)
  await screen.findByText('四方案对照',{exact:false})
  expect(document.querySelector('.owner .metrics dt')?.textContent).toBe(audience==='business'?'企业期末现金':'个人税后实收')
  expect(document.querySelectorAll('.owner-table thead th')).toHaveLength(5)
  for(const q of ['股东分红','分红','老板工资','留存']){
    expect(discover(model.library,q,audience==='personal'?'personal':'business').tools.some(t=>t.to.includes('cn-owner-company'))).toBe(true)
  }
})

it('V14/V15 reconciles the 80 and 110 cases with zero baseline drift on changing salary',async()=>{
  await loadOwner()
  const before=table()
  expect(amount('payroll',0)).toBe('¥1,100,000.00')
  edit('staff','1100000')
  edit('staffW','full')
  expect(table()).toBe(before)
  const fixed=amount('received',0)
  expect(amount('payroll',1)).toBe('¥1,160,000.00')
  expect(cell('e',1).textContent).toContain('+¥6,500.00')
  edit('wageB','300000')
  expect(amount('payroll',1)).toBe('¥1,100,000.00')
  expect(amount('received',0)).toBe(fixed)
  edit('wageB','360000')
  expect(table()).toBe(before)
  edit('staffW','part')
  edit('staffWPart','300000')
  expect(table()).toBe(before)
  edit('staffWPart','300001')
  expect(screen.getByRole('alert').textContent).toContain('超过对应基准')
  expect(table()).toBeUndefined()
})

it('V16 separates cash, retained profit and personal income, pausing for minority ownership',async()=>{
  await loadOwner()
  const original=table()
  expect(amount('received',0)).toBe(amount('salaryNet',0))
  expect(amount('dt',0)).toBe('¥0.00')
  expect(amount('retained',0)).toBe(amount('n',0))
  expect(amount('received')).not.toBe(amount('salaryNet'))
  edit('share','60')
  expect(screen.getByRole('alert').textContent).toContain('超出首版范围')
  expect(table()).toBeUndefined()
  edit('share','100')
  expect(table()).toBe(original)
})

it('V17 invalid fields discard the prior projection and block export until corrected',async()=>{
  await loadOwner()
  for (const [id,bad] of [['share','110'],['dividendC','-0.01'],['wageA',''],['wageB','oops'],['staffE','unknown']] as const) {
    const prior=input(id).value
    edit(id,bad)
    expect(input(id).getAttribute('aria-invalid')).toBe('true')
    expect(table()).toBeUndefined()
    expect(document.querySelector('.owner-actions')).toBeNull()
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/)
    edit(id,prior)
    expect(table()).toBeTruthy()
  }
})

it('V18 disallows excess or unknown limits without rewriting the proposed dividend',async()=>{
  await loadOwner()
  edit('limitC','amount')
  edit('capC','0')
  expect(amount('ceiling')).toBe('¥0.00')
  expect(amount('received')).toBe('不可执行')
  expect(input('dividendC').value).toBe('240000')
  expect(document.querySelector('.owner-status strong')?.textContent).not.toContain('C')
  expect(document.querySelector('.owner-risk')?.textContent).toContain('其他上限 H')
  edit('limitC','unknown')
  expect(amount('ceiling')).toBe('待补充')
  edit('limitC','none')
  edit('opening','')
  expect(amount('cash')).toBe('待补充')
  expect(amount('ceiling')).toBe('待补充')
  edit('opening','160000')
  expect(amount('executed')).toBe('¥240,000.00')
})

it('V19 exports the review state for an unverified tax year then recalculates',async()=>{
  const download=vi.spyOn(model,'downloadFile').mockImplementation(()=>{})
  await loadOwner()
  const prior=table()
  edit('year','2028')
  for(const k of ['t','s','dt','received','cash','retained']) expect(amount(k)).toBe('待复核')
  fireEvent.click(button('下载 Markdown 报告'))
  const md=download.mock.calls[0][1]
  expect(md).toContain('2028 年')
  expect(md).toContain('待复核')
  expect(md).toContain('暂无可排序方案')
  expect(md).not.toContain('保证节税')
  edit('year','2026')
  expect(table()).toBe(prior)
  edit('region','上海')
  expect(amount('t')).toBe('待复核')
  edit('verified','yes')
  expect(table()).toBe(prior)
})

it('V20 identifies every provision, source type, dates, original URL and Studio record',async()=>{
  await loadOwner()
  const notes=document.querySelector('.owner-notes')!
  expect(notes.textContent).toContain('用户输入假设')
  expect(notes.textContent).toContain('站内与地区测算参数')
  expect(notes.querySelectorAll('article')).toHaveLength(ownerRules.length)
  for(const [idx,rule] of ownerRules.entries()){
    const source=rule.references[0]
    const article=notes.querySelectorAll('article')[idx]
    for(const text of [source.docNumber,source.clause,source.contentReviewedAt,source.authority,'原文直链',rule.subject]){
      expect(article.textContent).toContain(text)
    }
    expect(article.querySelector('a')!.getAttribute('href')).toBe(source.url)
    expect(article.querySelector('a+a')!.getAttribute('href')).toBe('/studio?tab=sources&source='+source.id)
  }
})

it('V21/V28 displays, prints and exports the same updated cells, deltas, dates and restrictions',async()=>{
  const print=vi.spyOn(window,'print').mockImplementation(()=>{})
  const download=vi.spyOn(model,'downloadFile').mockImplementation(()=>{})
  await loadOwner()
  edit('wageB','371012.34')
  edit('dividendC','219999.99')
  const current=table()
  fireEvent.click(button('切换深色模式'))
  fireEvent.click(button('打印 / 导出 PDF'))
  expect(print).toHaveBeenCalledOnce()
  expect(table()).toBe(current)
  fireEvent.click(button('下载 Markdown 报告'))
  const md=download.mock.calls[0][1]
  for(const td of document.querySelectorAll('.owner-table td')){
    expect(md).toContain(td.firstChild?.textContent+'（'+td.querySelector('small')?.textContent+'）')
  }
  for(const line of ['2026 年','人民币元','工资不含','¥371,012.34','¥219,999.99','延后分红不代表永久节税','不含增值税']) expect(md).toContain(line)
})

it('V12/V13/O06 restores identical inputs in the other zone and shares only a non-financial link',async()=>{
  const snapshot='taxatlas:smart-snapshots:v1'
  const slots=JSON.stringify([smartPresets[0].input])
  sessionStorage.setItem(snapshot,slots)
  const smartKey=plannerKey('cn-smart-diagnostic',model.baseline.cn)+':input'
  sessionStorage.setItem(smartKey,JSON.stringify(smartPresets[1].input))
  await loadOwner()
  edit('wageB','389741.99')
  const before=table()
  scope('个人与家庭')
  expect(table()).toBe(before)
  fireEvent.click(link('企业与经营'))
  fireEvent.click(document.querySelector('.task-links a[href*="cn-owner-company"]')!)
  await screen.findByText('四方案对照',{exact:false})
  expect(input('wageB').value).toBe('389741.99')
  expect(table()).toBe(before)
  expect(sessionStorage.getItem(snapshot)).toBe(slots)
  expect(sessionStorage.getItem(smartKey)).toBe(JSON.stringify(smartPresets[1].input))
  expect(sessionStorage.getItem(key)).toContain('389741.99')
  expect(JSON.stringify(localStorage)).not.toContain('389741')
  const writeText=vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}})
  fireEvent.click(button('复制工具链接'))
  await screen.findByText('链接已复制')
  expect(writeText).toHaveBeenCalledWith(location.origin+path+'&scope=business')
})

it('V13 transfers only declared entity fields after explicit consent',async()=>{
  visit('/planners?tool=cn-entity-switch&scope=business')
  const transfer=await screen.findByRole('button',{name:'转入老板与企业四方案模拟器'})
  expect(document.querySelector('.tool-chart svg.recharts-surface')).toBeTruthy()
  change(screen.getByLabelText(/全年不含税销售额元/),'782345.67')
  fireEvent.click(transfer)
  expect(screen.getByText(/不含税销售额 → 营业收入/).textContent).toContain('782345.67 元')
  expect(sessionStorage.getItem(key)).toBeNull()
  fireEvent.click(button('取消'))
  expect(sessionStorage.getItem(key)).toBeNull()
  fireEvent.click(transfer)
  fireEvent.click(button('确认带入并核对'))
  await screen.findByText('请核对输入，已暂停测算')
  expect(input('revenue').value).toBe('782345.67')
  expect(input('cost').value).toBe('78234.57')
  expect(input('costW').value).toBe('unknown')
  expect(input('costE').value).toBe('unknown')
  expect(table()).toBeUndefined()
})

it.each([
  ['none','0','无此情形','¥488,632.50'],
  ['applies','0','公司法第 225 条减资补亏后禁分限制尚未解除','¥0.00'],
  ['applies','400000','第 225 条禁分阈值已达，但仍须核实股东会决议等其余分配条件','¥488,632.50'],
  ['unknown','400000','第 225 条限制待核实','待核实'],
])('D07 synchronizes %s across screen, printable content and downloaded report',async(state,reserve,reason,ceiling)=>{
  const download=vi.spyOn(model,'downloadFile').mockImplementation(()=>{})
  await loadOwner()
  edit('reduction',state)
  edit('discretionaryReserve',reserve)
  expect(amount('ceiling')).toBe(ceiling)
  expect(input('dividendC').value).toBe('240000')
  expect(document.querySelector('.owner-output')?.textContent).toContain(reason)
  fireEvent.click(button('下载 Markdown 报告'))
  const md=download.mock.calls[0][1]
  expect(md).toContain(reason)
  expect(md).toContain('任意公积金累计额 '+reserve)
  expect(md).toContain(ceiling)
})

it('D09 explains a stale year above the results without raw IDs',async()=>{
  await loadOwner()
  edit('year','2028')
  const status=document.querySelector('.owner-status')!.textContent
  expect(status).toContain('小型微利企业优惠期间待复核 · 影响企业所得税 T 与税后利润 N')
  expect(status).not.toContain('owner-')
  expect(document.querySelector('.owner-notes details')?.textContent).toContain('owner-')
})

it('D11 switches the business ranking only, preserving every row, decision and input',async()=>{
  const download=vi.spyOn(model,'downloadFile').mockImplementation(()=>{})
  visit(path+'&scope=business')
  await screen.findByText('四方案对照',{exact:false})
  const snapshot=()=>[table(),window.sessionStorage.getItem(key),...Array.from(document.querySelectorAll('.owner-status p'),p=>p.textContent)]
  const before=snapshot()
  const order=()=>document.querySelector('.owner-status strong')!.textContent!
  expect(order()).toContain('按个人税后实收')
  change(screen.getByLabelText('可行方案排序'),'cash')
  expect(order()).toContain('按企业期末现金排序 · A')
  expect(snapshot()).toEqual(before)
  fireEvent.click(button('下载 Markdown 报告'))
  expect(download.mock.calls[0][1]).toContain(order())
  change(screen.getByLabelText('可行方案排序'),'received')
  expect(snapshot()).toEqual(before)
})
