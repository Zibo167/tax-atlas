// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DataProvider } from './data'
import { draftLabel } from './engines/ruleResolver'
import { baseline } from './studioModel'
import Studio from './Studio'
import Planners from './Planners'
import './planners/USA'
import './planners/China'

beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: Reflect.get(globalThis, 'jsdom').window.localStorage })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  HTMLElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 520, 300)
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
})

function open(tool: string) {
  return render(<MemoryRouter initialEntries={['/planners?tool=' + tool]}><DataProvider><Planners/></DataProvider></MemoryRouter>)
}
function update(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
const text = () => document.querySelector('.tool-results')!.textContent
const eligibility = (key: string) => document.querySelector('[data-account="' + key + '"]')!.getAttribute('data-status')

it('T-01 short draft blocks bonus outputs until explicit simulation', async () => {
  localStorage.setItem('taxatlas:studio:v1', JSON.stringify({
    cn: { 'expiringPolicies.1.effectiveTo': '2025-12-31' }, cnPolicyIds: baseline.cn.expiringPolicies.map(p => p.id),
    us: {}, entries: [],
  }))
  open('cn-salary-bonus')
  await screen.findByText('合并计税估算')
  expect(text()).toContain('27,880.00')
  expect(text()).not.toContain('建议年终奖')
  fireEvent.click(screen.getByLabelText('假设延续（草稿模拟）'))
  expect(document.body.textContent).toContain(draftLabel)
  expect(text()).toContain('19,670.00')
  expect(text()).toContain(draftLabel)
  fireEvent.click(screen.getByLabelText('假设延续（草稿模拟）'))
  expect(text()).not.toContain('19,670.00')
  expect(document.body.textContent).not.toContain(draftLabel)
})

it('T-01 uses the Studio opt-in across navigation and cannot silently extend published dates', async () => {
  const view = render(<MemoryRouter initialEntries={['/studio?tab=rules&region=cn&group=expiringPolicies']}>
    <DataProvider><Studio/></DataProvider></MemoryRouter>)
  fireEvent.change(document.getElementById('ps-expiringPolicies.1.effectiveTo')!, { target: { value: '2025-12-31' } })
  fireEvent.click(screen.getByLabelText('假设延续（草稿模拟）'))
  view.unmount()
  open('cn-salary-bonus')
  await screen.findByText('最优方案个税')
  expect(text()).toContain(draftLabel)
  fireEvent.click(screen.getByLabelText('假设延续（草稿模拟）'))
  expect(text()).toContain('合并计税估算')
})

it('T-02 changes exit tax, chart and summary together', async () => {
  open('us-accounts-sim')
  await screen.findByLabelText(/变现口径/)
  update(/税务居民所在地/, 'FL')
  update(/^持有年限年$/, '1')
  update(/年化价格涨幅/, '10')
  update(/年化股息率/, '0')
  expect(text()).toContain('$3,699.70')
  expect(text()).toContain('$75.50')
  update(/变现口径/, 'longTerm')
  expect(text()).toContain('$3,723.72')
  expect(text()).toContain('$51.48')
  expect(document.querySelector('.tool-chart h3')?.textContent).toContain('非当年年末变现')
})

it('T-04 unknown, zero compensation, savings and explicit theory', async () => {
  open('us-accounts-sim')
  await screen.findByLabelText(/供款模式/)
  expect(eligibility('hsa')).toBe('pending')
  expect(eligibility('traditional401k')).toBe('pending')
  update(/年度普通收入/, '0')
  for (const key of ['traditional401k', 'traditionalIra', 'roth', 'taxable']) expect(eligibility(key)).toBe('blocked')
  expect(text()).not.toContain('期末最高')
  expect(document.querySelector('.tool-chart')).toBeNull()
  update(/应税账户资金来源/, 'savings')
  expect(text()).toContain('应税账户 期末最高')
  expect(text()).toContain('既有税后储蓄')
  update(/供款模式/, 'theoretical')
  expect(screen.getByRole('alert').textContent).toContain('理论复利比较')
  expect(eligibility('traditionalIra')).toBe('available')
  expect(eligibility('traditional401k')).toBe('available')
  update(/供款模式/, 'actual')
  expect(eligibility('traditionalIra')).toBe('blocked')
  expect(text()).not.toContain('理论复利比较')
})

it('T-04 independently gates plan, IRA, MAGI and monthly HSA', async () => {
  open('us-accounts-sim')
  await screen.findByLabelText(/参加雇主退休计划/)
  update(/参加雇主退休计划/, 'no')
  expect(eligibility('traditional401k')).toBe('blocked')
  expect(eligibility('traditionalIra')).toBe('available')
  update(/参加雇主退休计划/, 'yes')
  expect(eligibility('traditional401k')).toBe('available')
  expect(eligibility('traditionalIra')).toBe('pending')
  update(/调整后总收入/, '168000')
  expect(eligibility('roth')).toBe('blocked')
  update(/具备合格高免赔额医保/, 'yes')
  update(/无冲突保险/, 'yes')
  expect(eligibility('hsa')).toBe('available')
  update(/月初合格覆盖月数/, '6')
  expect(eligibility('hsa')).toBe('blocked')
})

it.each(['us-invest-tax', 'us-loss-harvest', 'us-accounts-sim', 'us-nra-ucits', 'us-equity-comp'])(
  'T-03 year selection and state review warning on %s', async tool => {
    open(tool)
    await screen.findByText('典型场景')
    expect(document.querySelector('.rule-changes')?.textContent).toContain('us-2026')
    update(/美国税年/, '2027')
    expect(document.querySelector('.rule-changes')?.textContent).toContain('us-2027')
    expect(document.body.textContent).toContain('2027 州税参数待核实')
    expect(document.body.textContent).toContain('2028 年起生效')
    if (tool === 'us-invest-tax') {
      update(/短期净利得/, '0')
      update(/长期净利得/, '0')
      expect(text()).toContain('$12,889.50')
      fireEvent.click(screen.getByLabelText(/夫妻分别申报/))
      expect(text()).toContain('MFS 联邦税')
      expect(document.querySelector('.tool-chart')).toBeNull()
    }
    update(/美国税年/, '2026')
    expect(document.querySelector('.rule-changes')?.textContent).toContain('us-2026')
  })

it('T-03 preserves independent year drafts and resets only the selected year', () => {
  render(<MemoryRouter initialEntries={['/studio?tab=rules&region=us']}><DataProvider><Studio/></DataProvider></MemoryRouter>)
  const field = () => document.getElementById('ps-federal.standardDeduction.single') as HTMLInputElement
  expect(field().value).toBe('16100')
  fireEvent.change(field(), { target: { value: '16101' } })
  update(/美国税年/, '2027')
  expect(field().value).toBe('16600')
  fireEvent.change(field(), { target: { value: '16701' } })
  update(/美国税年/, '2026')
  expect(field().value).toBe('16101')
  fireEvent.click(screen.getByText('恢复本站整理版'))
  expect(field().value).toBe('16100')
  update(/美国税年/, '2027')
  expect(field().value).toBe('16701')
})
