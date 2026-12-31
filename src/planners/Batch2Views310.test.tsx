// @vitest-environment jsdom
import { afterEach, beforeAll, afterAll, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import CrossBorderWizard from '../CrossBorderWizard'
import { activeRules, baseline } from '../studioModel'
import EvidenceOverview from '../EvidenceOverview'
import { SmartDiagnostic } from './SmartDiagnostic'
import China from './China'
import PlannerSources from './PlannerSources'

beforeAll(()=>{
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}})
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,480,300))
})
afterAll(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})
afterEach(()=>{cleanup();sessionStorage.clear()})
const fill=(name:string|RegExp,value:string)=>fireEvent.change(screen.getByLabelText(name),{target:{value}})
const click=(name:string|RegExp)=>fireEvent.click(screen.getByLabelText(name))
const cn=baseline.cn

it('T-05 · 待核、明确排除与独立身份门槛，零天不误报',()=>{
  render(<MemoryRouter><CrossBorderWizard/></MemoryRouter>)
  const region=screen.getByRole('region',{name:'多国税务居民速判'})
  expect(within(region).getByRole('alert').textContent).toContain('185 天')
  fill('美国当年停留天数','0')
  expect(region.textContent).toContain('暂不可定性为 NRA')
  expect(region.textContent).not.toContain('NRA · 美国非居民')
  fill('美国公民','no')
  expect(region.textContent).not.toContain('NRA · 美国非居民')
  fill('有效绿卡持有人','no')
  expect(region.textContent).toContain('NRA · 美国非居民')
  for (const label of ['有效绿卡持有人','美国公民']) {
    fill(label,'yes')
    expect(region.textContent).toContain('美国税务居民')
    expect(within(region).getByRole('alert').textContent).not.toContain('已满 31 天')
    fill(label,'no')
  }
})

it('T-05 · 实际起止日提示分期，日期冲突暂停',()=>{
  render(<MemoryRouter><CrossBorderWizard/></MemoryRouter>)
  fill('本年居民期开始','2026-08-01')
  expect(document.body.textContent).toContain('暂停全年定性')
  fill('本年居民期结束','2026-07-31')
  expect(document.querySelector('.wizard-spt')).toBeNull()
  expect(screen.getByRole('alert').textContent).toContain('终日不早于起日')
})

it('T-05 · 混合身份年份剔除实际天数及加比提示',()=>{
  render(<MemoryRouter><CrossBorderWizard/></MemoryRouter>)
  click(/更紧密联系例外/)
  expect(screen.getByText(/例外待核/)).toBeTruthy()
  click(/协定加比规则/)
  expect(screen.getByText(/不能自行选择一国/)).toBeTruthy()
  click('F-1 前 5 年豁免')
  fill('2026 年豁免天数','121')
  expect(screen.getByText(/不能超过该年/)).toBeTruthy()
  fill('2026 年豁免天数','1')
  fill('2025 年豁免天数','2')
  fill('2024 年豁免天数','2')
  expect(document.querySelector('.wizard-spt')?.textContent).toContain('加权计入 183 天')
})

it('T-05 · 中国支付美国，主体和年度同步改变国内法与上限',()=>{
  render(<MemoryRouter><CrossBorderWizard/></MemoryRouter>)
  fill('所得来源国','CN')
  const cells=(name:string)=>within(screen.getByRole('rowheader',{name}).closest('tr')!)
    .getAllByRole('cell').map(cell=>cell.textContent)
  for (const name of ['股息','利息']) expect(cells(name)).toEqual(['20%','10%','10 个百分点'])
  expect(cells('特许权使用费')).toEqual(['分类计税','10%','—'])
  expect(cells('设备特许权使用费')[1]).toEqual('7%')
  expect(document.body.textContent).toContain('须满足协定待遇条件')
  fill('主体与持股比例','corpUnder10')
  expect(cells('股息')).toEqual(['10%','10%','持平'])
  fill('支付年度','2027')
  expect(cells('股息')).toEqual(['待核','待核','—'])
})

it("T-06 · A' 与 S2 同屏，已知税额覆盖及关闭",()=>{
  render(<MemoryRouter><SmartDiagnostic rules={cn}/></MemoryRouter>)
  expect(document.body.textContent).toContain('未优化假设参照 A（假设年终奖并入且未填报专项附加扣除）')
  fireEvent.click(screen.getByRole('button',{name:/当前实际税务处理/}))
  click(/启用真实当前/)
  click('年终奖已单独计税')
  fill(/本人已报子女/,'24000')
  fill(/本人已报赡养/,'36000')
  fill(/本人已报房贷/,'12000')
  const actual=screen.getByRole('region',{name:'真实当前假设基线'})
  expect(actual.textContent).toContain('¥19,550')
  expect(actual.textContent).toContain('¥5,670')
  expect(document.body.textContent).toContain('当年税负减少 21,680 元')
  expect(document.body.textContent).toContain('可支配现金减少 11,920 元')
  click(/使用已知家庭/)
  fill(/已知家庭全年实际税额（含配偶）/,'19000')
  expect(actual.textContent).toContain('¥5,120')
  click(/启用真实当前/)
  expect(document.querySelector('.actual-baseline')).toBeNull()
})

it('T-07 · 四阶段压力测试和经营迁移提示',()=>{
  const {unmount}=render(<MemoryRouter><SmartDiagnostic rules={cn}/></MemoryRouter>)
  fireEvent.click(screen.getByRole('button',{name:/超高收入/}))
  expect(document.body.textContent).toContain('税盾不计入现金')
  click(/已核同期利润/)
  fill(/处置年度主营应税利润/,'1256001')
  expect(document.body.textContent).toContain('跨越小微门槛')
  for (const term of ['买入 ·','年度持有 ·','处置 ·','利润分配 ·','计税基础']) expect(document.querySelector('.smart-house')?.textContent).toContain(term)
  unmount()
  render(<MemoryRouter><China rules={cn} tool="cn-entity-switch"/></MemoryRouter>)
  for (const term of ['简化理论上限','第 225 条','自然人代开增值税','转入老板与企业四方案模拟器']) expect(document.body.textContent).toContain(term)
})

it('T-08 · 显式选择减半，草稿截止日变化即撤销，转租不误算产权税',()=>{
  const view=(rules:typeof cn)=><MemoryRouter initialEntries={['/?section=rental']}>
    <China rules={rules} tool="cn-property-invest"/></MemoryRouter>
  const {rerender}=render(view(cn))
  const total=()=>screen.getByText('查账三税合计').nextElementSibling!.textContent
  expect(total()).toBe('¥636.80')
  click(/符合自然人小规模/)
  expect(total()).toBe('¥526.40')
  const i=cn.expiringPolicies.findIndex(p=>p.id==='exp-cn-slpe')
  rerender(view(activeRules('cn',{['expiringPolicies.'+i+'.effectiveTo']:'2025-12-31'})))
  expect(total()).toBe('¥636.80')
  click('转租（非产权人）')
  fill(/支付的本月原租金/,'1000')
  fill(/已实缴其他相关税费/,'200')
  expect(total()).toBe('¥320.00')
})

it('T-09 · 主目录统计与两条华州 DOR 直链可见',()=>{
  render(<MemoryRouter><EvidenceOverview/><PlannerSources tool="us-invest-tax"/></MemoryRouter>)
  expect(document.body.textContent).toContain('94 项来源记录 · 50 原文直链 · 61 登记内容核验 · 5 链接待核')
  for (const suffix of ['do-you-owe-capital-gains-tax','new-tiered-rates-washingtons-capital-gains-tax']) {
    const link=document.querySelector<HTMLAnchorElement>('a[href$="'+suffix+'"]')
    expect(link?.hostname).toBe('dor.wa.gov')
  }
  expect(document.body.textContent).toContain('Standard Deduction 行')
})
