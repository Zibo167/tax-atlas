// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { activeRules, baseline } from '../studioModel'
import { smartDiagnostic } from '../engines/cnSmartDiagnosticEngine'
import { fmt } from './smartReport'
import { SmartSnapshots } from './SmartSnapshots'
import { smartPresets } from './smartPresets'

const [employee, family, business] = smartPresets.map(preset => preset.input)
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const pin = () => button('暂存当前快照')
const rules = baseline.cn
const storage = Object.getPrototypeOf(window.sessionStorage) as Storage

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.sessionStorage.clear()
})

it('T06 · 旧快照与含租赁类型的新快照同存，恢复后仍排除普通交易税率', async () => {
  const user = userEvent.setup()
  const restore = vi.fn()
  const rental = { ...business, transaction: 'real_estate_rental' as const }
  const view = (input: typeof employee) => <SmartSnapshots input={input} rules={rules} onRestore={restore}/>
  const { rerender, unmount } = render(view(business))
  await user.click(pin())
  rerender(view(rental))
  await user.click(pin())
  unmount()
  render(view(employee))
  await user.click(button('恢复快照 1'))
  expect(restore).toHaveBeenLastCalledWith(business)
  await user.click(button('恢复快照 2'))
  expect(restore).toHaveBeenLastCalledWith(rental)
  expect(smartDiagnostic(restore.mock.lastCall![0], rules).soleReason).toContain('出租不动产超出本工具范围')
})

it('compares up to three sets of assumptions, restores them and clears only tab snapshots', async () => {
  const user = userEvent.setup()
  const restore = vi.fn()
  const view = (input: typeof employee) => <SmartSnapshots input={input} rules={rules} onRestore={restore}/>
  const write = vi.spyOn(storage, 'setItem')
  const { rerender, unmount } = render(view(employee))
  expect(write).not.toHaveBeenCalled()
  expect(screen.getByText(/关闭即清除/)).toBeTruthy()
  await user.click(pin())
  expect(screen.queryByRole('table')).toBeNull()
  await user.click(button('恢复快照 1'))
  expect(restore).toHaveBeenCalledWith(employee)

  const second = { ...family, housingFundBaseMonthly: 17654, companyBuyHousePrice: 3200000 }
  rerender(view(second))
  await user.click(pin())
  const table = within(screen.getByRole('table', { name: '我的自定义方案对比表' }))
  const report = smartDiagnostic(second, rules)
  for (const [label, value] of [
    ['现状税负', fmt(report.baseline.tax)], ['最优税负', fmt(report.best.tax)],
    ['预计节税', fmt(report.saving)], ['最优方案', report.best.name], ['方案净现金', fmt(report.best.net)],
    ['住房扣除', '首套房贷'], ['年住房支出', '¥62,400'], ['模拟购房价', '¥3,200,000'],
  ]) expect(table.getByRole('rowheader', { name: label }).parentElement!.lastChild!.textContent).toContain(value)

  rerender(view(business))
  await user.click(pin())
  expect(pin().disabled).toBe(true)
  expect(table.getAllByRole('columnheader')).toHaveLength(4)
  unmount()
  render(view(employee))
  expect(pin().disabled).toBe(true)
  await user.click(button('恢复快照 2'))
  expect(restore).toHaveBeenLastCalledWith(second)
  await user.click(button('移除快照 1'))
  expect(pin().disabled).toBe(false)
  expect(screen.queryByRole('button', { name: '恢复快照 1' })).toBeNull()
  expect(write).toHaveBeenCalledTimes(4)
  expect(write.mock.contexts.every(target => target === window.sessionStorage)).toBe(true)
  expect(window.sessionStorage.length).toBe(1)
  await user.click(button('清空快照'))
  expect(window.sessionStorage.length).toBe(0)
  expect(screen.queryByRole('table')).toBeNull()
})

it('ignores malformed stored inputs and can still compare in memory when writes fail', async () => {
  const user = userEvent.setup()
  const restore = vi.fn()
  vi.spyOn(storage, 'getItem').mockReturnValue(JSON.stringify([{ ...employee, childrenCount: 9999 }, {}]))
  vi.spyOn(storage, 'setItem').mockImplementation(() => { throw new Error('blocked') })
  const { rerender } = render(<SmartSnapshots input={employee} rules={rules} onRestore={restore}/>)
  expect(screen.queryByRole('table')).toBeNull()
  await user.click(pin())
  expect(screen.getByText(/仅在当前页面有效/)).toBeTruthy()
  rerender(<SmartSnapshots input={business} rules={rules} onRestore={restore}/>)
  await user.click(pin())
  expect(screen.getByRole('table')).toBeTruthy()
  await user.click(button('恢复快照 1'))
  expect(restore).toHaveBeenCalledWith(employee)
  await user.click(button('移除快照 2'))
  await user.click(button('移除快照 1'))
  expect(screen.queryByRole('button', { name: '恢复快照 1' })).toBeNull()
})

it('compares saved inputs under the active policy without rewriting the snapshots', async () => {
  const user = userEvent.setup()
  const draft = activeRules('cn', { 'smartPlanning.taxAdvHealthInsuranceAnnualCap': 1200 })
  const view = (input: typeof family, policy = rules) =>
    <SmartSnapshots input={input} rules={policy} onRestore={vi.fn()}/>
  const { rerender } = render(view(family))
  await user.click(pin())
  rerender(view(business))
  await user.click(pin())
  const saving = () => screen.getByRole('rowheader', { name: '预计节税' }).nextElementSibling!.textContent
  const before = saving()
  const write = vi.spyOn(storage, 'setItem')
  rerender(view(business, draft))
  expect(saving()).toBe(fmt(smartDiagnostic(family, draft).saving))
  expect(saving()).not.toBe(before)
  expect(write).not.toHaveBeenCalled()
})
