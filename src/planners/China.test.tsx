// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { baseline } from '../studioModel'
import China from './China'
import { DraftScope, plannerKey } from './usePlannerDraft'

beforeAll(()=>{
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}})
  HTMLElement.prototype.getBoundingClientRect=()=>new DOMRect(0,0,480,300)
  Object.defineProperties(HTMLElement.prototype,{
    clientWidth:{configurable:true,value:480},
    clientHeight:{configurable:true,value:300},
  })
})
afterEach(()=>{
  cleanup()
  sessionStorage.clear()
})

const entity = 'cn-entity-switch'
const salary = 'cn-salary-bonus'
function open(tool:string) {
  const rules = baseline.cn
  return render(<MemoryRouter><DraftScope.Provider value={plannerKey(tool,rules)}>
    <China tool={tool} rules={rules}/>
  </DraftScope.Provider></MemoryRouter>)
}
const field = (name:RegExp) => screen.getByLabelText<HTMLInputElement>(name)
const change = (el:HTMLElement,value:string) => fireEvent.change(el,{target:{value}})
const metric = (name:string) => screen.getByText(name,{selector:'dt'}).nextElementSibling!.textContent
const mode = (value:string) => change(screen.getByLabelText('申报周期与测算范围'),value)

function paused(el:HTMLInputElement,value:string,message:RegExp) {
  expect(el.value).toBe(value)
  expect(el.getAttribute('aria-invalid')).toBe('true')
  expect(document.getElementById(el.getAttribute('aria-describedby')!)?.textContent).toMatch(message)
  expect(document.querySelector('.metrics,.tool-details,.tool-chart,.tool-results table')).toBeNull()
  expect(document.querySelector('.tool-results')!.textContent).not.toMatch(
    /免征|最高净到手|转入老板|当前方案|最优|全部并入|建议年终奖|节税|¥|NaN|Infinity/)
}

it.each([
  ['quarterly',/当季不含税销售额元/], ['monthly',/当月不含税销售额元/], ['annual',/全年不含税销售额元/],
] as const)('D01 X03–04 · %s 保留键入、粘贴和失焦的真实文本，区分未填和零',async(period,label)=>{
  const user=userEvent.setup()
  open(entity)
  mode(period)
  const el=field(label)
  if (period!=='annual') paused(el,'',/待填写/)
  change(el,'300000')
  if (period==='quarterly') expect(metric('当期代收增值税')).toBe('¥3,000.00')
  await user.clear(el)
  paused(el,'',/待填写/)
  await user.tab()
  paused(el,'',/待填写/)
  await user.type(el,'-1')
  paused(el,'-1',/负数/)
  await user.tab()
  paused(el,'-1',/负数/)
  for(const text of ['-1','  ','abc','1e3','0.001']) {
    await user.clear(el)
    await user.paste(text)
    paused(el,text,!text.trim() ? /待填写/ : /负数|有效金额/)
    await user.tab()
    paused(el,text,!text.trim() ? /待填写/ : /负数|有效金额/)
  }
  change(el,'0')
  fireEvent.blur(el)
  expect(el.value).toBe('0')
  expect(document.querySelector('.metrics')!.textContent).not.toMatch(/NaN|Infinity|%/)
  if(period==='annual') expect(metric('最优路径税负率')).toBe('—')
  else expect(metric('增值税判断')).toBe('免征')
  change(el,'300000')
  expect(el.getAttribute('aria-invalid')).toBe('false')
  expect(metric(period==='annual'?'经营主体代收增值税':'当期代收增值税'))
    .toBe(period==='annual'?'¥0.00':'¥3,000.00')
})

it('D01 V12 · 兼容 3.0 保存的数字型月度与年度草稿',()=>{
  sessionStorage.setItem(plannerKey(entity,baseline.cn)+':main',JSON.stringify({
    revenue:600000, salary:123456, costRate:0.17, soleFees:3000, companyFees:12000,
    peakShare:0.5, year:2026, transaction:'ordinary_taxable_goods', mode:'monthly', period:7, sales:100000,
  }))
  open(entity)
  expect(field(/当月不含税销售额元/).value).toBe('100000')
  expect(metric('当期代收增值税')).toBe('¥1,000.00')
  mode('annual')
  expect(field(/全年不含税销售额元/).value).toBe('600000')
  expect(metric('经营主体代收增值税')).toBe('¥3,000.00')
})

it('D01 X05 · 按分保留起征点两侧输入，失焦不改变边界',()=>{
  open(entity)
  mode('quarterly')
  const el=field(/当季不含税销售额元/)
  for(const [value,vat,decision] of [
    ['299999.99','¥0.00','免征'],['300000','¥3,000.00','全额计税'],['300000.01','¥3,000.00','全额计税'],
  ]) {
    change(el,value)
    fireEvent.blur(el)
    expect(el.value).toBe(value)
    expect(metric('当期代收增值税')).toBe(vat)
    expect(metric('增值税判断')).toBe(decision)
  }
  fireEvent.keyDown(el,{key:'ArrowDown'})
  expect(el.value).toBe('300000.00')
  fireEvent.keyDown(el,{key:'ArrowUp'})
  expect(el.value).toBe('300000.01')
})

it('D01 V12 · 重进仍拦截非法草稿，切换范围只校验可见字段，预设清除错误',()=>{
  const annual=/全年不含税销售额元/
  const view=open(entity)
  change(field(annual),'-7')
  view.unmount()
  open(entity)
  paused(field(annual),'-7',/负数/)
  mode('monthly')
  change(field(/当月不含税销售额元/),'100000')
  expect(metric('当期代收增值税')).toBe('¥1,000.00')
  mode('annual')
  paused(field(annual),'-7',/负数/)
  fireEvent.click(screen.getByText('旺季集中收款'))
  expect(field(annual).value).toBe('800000')
  expect(document.querySelector('[aria-invalid=true]')).toBeNull()
  expect(metric('经营主体代收增值税')).toBe('¥4,000.00')
  mode('quarterly')
  paused(field(/当季不含税销售额元/),'',/待填写/)
})

it.each(['先改奖金','后降年薪'])('D02 X06、X07 · %s保留两项原值，修正跨档奖金后立即恢复',async(order)=>{
  const user=userEvent.setup()
  open(salary)
  const total=field(/年薪总额（含奖金）元/)
  const bonus=field(/当前年终奖元/)
  const target=order==='先改奖金'?bonus:total
  await user.clear(target)
  await user.paste(order==='先改奖金'?'380000':'70000')
  for(const phase of ['编辑','失焦']) {
    if(phase==='失焦') await user.tab()
    paused(total,order==='先改奖金'?'320000':'70000',/年终奖/)
    paused(bonus,order==='先改奖金'?'380000':'80000',/不能超过含奖年薪/)
    expect(document.body.textContent).not.toMatch(/按全部年薪|57,670|6,790/)
  }
  change(total,'320000')
  expect(field(/个人三险一金.*元/).value).toBe('24000')
  expect(field(/专项附加扣除.*元/).value).toBe('12000')
  for(const [value,tax,current] of [
    ['36000','¥1,080.00','¥21,760.00'],['36001','¥3,390.10','¥24,069.90'],
  ]) {
    change(bonus,value)
    expect(metric('当前奖金单独税额')).toBe(tax)
    expect(metric('当前方案个税')).toBe(current)
    expect(metric('全部并入个税')).toMatch(/^¥/)
    expect(metric('最优方案个税')).toMatch(/^¥/)
  }
})

it('D02 · 逐项拦截无效金额，预设恢复，明确零年薪时税率无分母',()=>{
  open(salary)
  for(const label of [/年薪总额.*元/,/当前年终奖元/,/个人三险一金.*元/,/专项附加.*元/,/养老金缴存元/,/其他合法扣除元/]) {
    const el=field(label)
    const original=el.value
    for(const text of ['','-1','无效']) {
      change(el,text)
      fireEvent.blur(el)
      paused(el,text,text?/负数|有效金额/:/待填写/)
    }
    change(el,original)
  }
  change(field(/当前年终奖元/),'0')
  change(field(/年薪总额.*元/),'0')
  expect(metric('最优有效税率')).toBe('—')
  change(field(/当前年终奖元/),'80000')
  fireEvent.click(screen.getByText('月薪 2 万＋奖金 8 万'))
  expect(field(/年薪总额.*元/).value).toBe('320000')
  expect(field(/当前年终奖元/).value).toBe('80000')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('D11 keeps the mixed-year assumption next to the annual result',()=>{
  open(entity)
  change(screen.getByLabelText('增值税所属年度'),'2025')
  const result=document.querySelector('.tool-results .metrics')!
  expect(result.nextElementSibling?.textContent).toContain('增值税所属期（2025 年），其余税种继续沿用 2026 年规则参数')
})
