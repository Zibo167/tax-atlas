// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Compliance from './Compliance'
import { assessCompliance, localDate, normalizeInput, reviewLabels, type ComplianceInput } from './engines/complianceEngine'
import { complianceHash, loadComplianceDraft, presets, readComplianceParams, saveComplianceDraft } from './complianceParams'
import { buildComplianceMarkdown } from './complianceReport'

const llc:ComplianceInput={identity:'us-smllc-foreign',jurisdiction:'US-DE',taxYear:2026,assessmentDate:'2026-12-31'}
afterEach(()=>{cleanup();sessionStorage.clear();vi.useRealTimers()})

it('T-10 · 本地日按调用时间计算，与固定核验日分开',()=>{
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026,9,9,0,1))
  expect(localDate()).toBe('2026-10-09')
  const today=()=>assessCompliance({identity:llc.identity,jurisdiction:llc.jurisdiction})
  expect(today().input.assessmentDate).toBe('2026-10-09')
  vi.setSystemTime(new Date(2028,1,29,23,58))
  expect(today().input.assessmentDate).toBe('2028-02-29')
  expect(today().coverage).toContain('来源覆盖缺口')
  expect(today().scopeLabel).toContain('资料验证截止日 2026-12-31')
})

it.each([
  ['2027-01-01','2026-01-01'],
  ['2028-02-29','2026-02-28'],
])('DEF-V310-TIME-01 · 本地 %s 时仅传所属年及四个示例均落在 %s',(today,expected)=>{
  vi.useFakeTimers()
  vi.setSystemTime(new Date(today+'T00:01:00'))
  const company={identity:'cn-small-llc',jurisdiction:'CN-PARK'} as const
  expect(normalizeInput({...company,taxYear:2026}).assessmentDate).toBe(expected)
  expect(normalizeInput({...company,taxYear:2026,assessmentDate:'2026-02-29'}).assessmentDate).toBe(expected)
  expect(presets).toHaveLength(4)
  for (const {input} of presets) {
    const scope=normalizeInput(input)
    expect(scope).toMatchObject({taxYear:2026,assessmentDate:expected})
    expect(readComplianceParams('',complianceHash(scope))).toEqual(scope)
    const result=assessCompliance(input)
    expect(result.coverage).toBe('')
    expect(result.findings.map(f=>f.id)).not.toContain('cn-sunset-2027')
  }
})

it.each(['2027-01-01','2028-02-29'])('DEF-V310-TIME-01 · %s 无参页面取当天，点击示例切换到指定年份',today=>{
  vi.useFakeTimers()
  vi.setSystemTime(new Date(today+'T00:01:00'))
  render(<MemoryRouter initialEntries={['/compliance']}><Compliance/></MemoryRouter>)
  const date=()=>screen.getByLabelText<HTMLInputElement>('精确日期').value
  expect(date()).toBe(today)
  for (const {label} of presets) {
    fireEvent.click(screen.getByText(label))
    expect(date()).toBe(today==='2028-02-29'?'2026-02-28':'2026-01-01')
  }
  fireEvent.click(screen.getByText('清空自查草稿'))
  expect(date()).toBe(today)
})

it('DEF-V310-TIME-01 · 显式跨年保留两项，网址仍以有效日期为准',()=>{
  const result=assessCompliance({...llc,taxYear:2026,assessmentDate:'2027-01-15'})
  expect(result.input).toMatchObject({taxYear:2026,assessmentDate:'2027-01-15'})
  expect(result.coverage).toContain('跨年')
  expect(result.coverage).toContain('来源覆盖缺口')
  expect(readComplianceParams('?year=2028&date=2024-02-29','').taxYear).toBe(2024)
})

it('DEF-V310-TIME-01 · 无效年份按有效日期或本地当天确定',()=>{
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2028,1,29))
  for (const taxYear of [999,10000,2026.5,NaN,undefined]) {
    expect(normalizeInput({...llc,taxYear,assessmentDate:'bad'})).toMatchObject({assessmentDate:'2028-02-29',taxYear:2028})
    expect(normalizeInput({...llc,taxYear})).toMatchObject({assessmentDate:'2026-12-31',taxYear:2026})
  }
})

it.each([
  [2023,'2026-01-01',true],[2026,'2024-12-31',true],[2026,'2026-12-31',false],
  [2026,'2027-01-01',true],[2028,'2026-12-31',true],[2028,'2028-02-10',true],
] as const)('T-10 · 所属年度 %i 与评估日 %s 双重覆盖检查',(taxYear,assessmentDate,gap)=>{
  const r=assessCompliance({...llc,taxYear,assessmentDate})
  expect(r.coverage.includes('来源覆盖缺口')).toBe(gap)
  expect(buildComplianceMarkdown(r).includes('来源覆盖缺口')).toBe(gap)
})

it('T-10 · 三地联动按规则编号去重，否与未作答分开',()=>{
  const input:ComplianceInput={...llc,sites:{registered:'US-DE',operating:'US-CA',residence:'CN-MAINLAND'}}
  const a=assessCompliance(input)
  const ids=a.findings.map(f=>f.id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const id of ['us-de-annual','us-ca-sourcing','cross-cn-us','cn-mainland']) expect(ids).toContain(id)
  expect(a.progress.unknown).toBe(a.findings.length)
  const b=assessCompliance({...input,negative:['us-5472']})
  expect(b.negativeLabels).toHaveLength(1)
  expect(b.unanswered).toBe(a.unanswered-1)
  expect(b.counts).toEqual(a.counts)
  const md=buildComplianceMarkdown(b)
  for (const s of ['注册地 特拉华州','实际经营地 加州','税务居民地 中国内地','明确否','事实未确认']) expect(md).toContain(s)
  expect(md).not.toMatch(/已合规通过|绿灯/)
})

it.each(Object.entries(reviewLabels))('T-10 · 进度 %s 不消除高风险和官方出处',(value,label)=>{
  const a=assessCompliance({...llc,scenarios:['us-5472','us-shell']})
  const b=assessCompliance({...a.input,reviews:{'us-5472':value as keyof typeof reviewLabels}})
  expect(b.counts).toEqual(a.counts)
  expect(b.hasLegalRisk).toBe(true)
  const md=buildComplianceMarkdown(b)
  expect(md).toContain('**核查进度** '+label)
  expect(md).toContain('https://www.irs.gov/instructions/i5472')
})

it('T-10 · 地区必须在主动分享预览列明，进度与否留在本机',()=>{
  const input=normalizeInput({...llc,sites:{registered:'US-DE',operating:'US-CA'},negative:['us-shell'],reviews:{'us-de-annual':'evidenced'}})
  const hash=complianceHash(input)
  expect(hash).toContain('operating=US-CA')
  expect(hash).not.toMatch(/us-shell|evidenced|reviews|negative/)
  const restored=readComplianceParams('',hash+'&residence=unknown&reviews=evidenced')
  expect(restored.sites).toEqual(input.sites)
  expect(restored.reviews).toEqual({})
  saveComplianceDraft({input,incompleteDate:false})
  expect(loadComplianceDraft()?.input).toEqual(input)
})

it('T-10 · 逐条核查与示例清空后常规项同步，重评不沿用旧进度',()=>{
  render(<MemoryRouter><Compliance/></MemoryRouter>)
  fireEvent.click(screen.getByText('外资 LLC 漏报 5472'))
  fireEvent.change(screen.getByLabelText('精确日期'),{target:{value:'2026-12-31'}})
  fireEvent.click(screen.getByText(/清空已选/))
  fireEvent.click(screen.getByRole('button',{name:/明确否.*5472/}))
  const assess=()=>fireEvent.click(screen.getByText(/一键判断合规风险/))
  assess()
  const report=screen.getByRole('region',{name:'合规风险预判底稿'})
  expect(report.textContent).not.toContain('绿灯')
  expect(report.textContent).toContain('事实未确认 2 项')
  expect(report.textContent).toMatch(/明确否.*5472/)
  fireEvent.change(within(report).getAllByLabelText(/核查进度 ·/)[0],{target:{value:'evidenced'}})
  expect(report.textContent).toContain('已核凭证 1 项')
  expect(loadComplianceDraft()?.input.reviews).toEqual(expect.objectContaining({[report.querySelector('article')!.id.slice(8)]:'evidenced'}))
  expect(report.textContent).toContain('事实未确认 1 项')
  fireEvent.change(screen.getByLabelText('实际经营地'),{target:{value:'US-CA'}})
  expect(document.querySelector('.cr-report')).toBeNull()
  fireEvent.click(screen.getByText('生成含条件的链接'))
  const preview=screen.getByRole('region',{name:'核对分享条件'})
  expect(preview.textContent).toContain('US-CA')
  expect(preview.textContent).not.toContain('已核凭证')
  assess()
  expect(document.querySelector('.cr-progress-summary')?.textContent).toContain('已核凭证 0 项')
})
