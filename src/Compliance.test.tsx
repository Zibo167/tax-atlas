// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import Compliance from './Compliance'
import { disclaimerHeading, mandatoryDisclaimer, riskRules } from './engines/complianceEngine'
import { sources } from './studioModel'

function Location() {
  const {search,hash} = useLocation()
  return <output aria-label="当前条件">{search + hash}</output>
}

function visit(path = '/compliance') {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={[path]}><Compliance/><Location/></MemoryRouter>)
  return user
}
const identity = () => screen.getByLabelText<HTMLSelectElement>('经营 / 纳税身份')
const jurisdiction = () => screen.getByLabelText<HTMLSelectElement>('所在地')
const date = () => screen.getByLabelText<HTMLInputElement>('精确日期')
const evaluate = () => screen.getByRole('button',{name:'确认“仅供参考”并一键判断合规风险'})
const report = () => screen.getByRole('region',{name:'合规风险预判底稿'})

afterEach(()=>{
  cleanup()
  vi.restoreAllMocks()
  delete document.documentElement.dataset.theme
})

it('requires a fresh click, keeps the entire notice at both ends and supports an empty baseline',async()=>{
  const user = visit()
  expect(Array.from(identity().querySelectorAll('optgroup'),g=>g.children.length)).toEqual([6,8])
  expect(Array.from(jurisdiction().querySelectorAll('optgroup'),g=>g.children.length)).toEqual([4,7,4])
  expect(date().value).toBe('2026-12-29')
  const banner = screen.getByRole('complementary',{name:disclaimerHeading})
  expect(banner.textContent).toBe(mandatoryDisclaimer)
  expect(banner.querySelector('button')).toBeNull()
  expect(evaluate().parentElement?.textContent).toContain('任何实践必须经持证专业人士独立判断')
  expect(document.querySelector('.cr-report')).toBeNull()
  await user.click(evaluate())
  expect(report().textContent).toContain('当前设定下以常规法定合规义务为主')
  expect(report().textContent).toContain('绿灯')
  expect(report().firstElementChild?.textContent).toBe(mandatoryDisclaimer)
  expect(report().lastElementChild?.textContent).toBe(mandatoryDisclaimer)
  expect(screen.getAllByRole('complementary',{name:disclaimerHeading})).toHaveLength(3)
  await user.click(screen.getByRole('button',{name:/^2027/}))
  expect(document.querySelector('.cr-report')).toBeNull()
  expect(date().value).toBe('2027-12-29')
  await user.click(evaluate())
  expect(report().textContent).toContain('2027-12-31集中到期')
  expect(report().textContent).toContain('黄灯')
  fireEvent.change(date(),{target:{value:''}})
  expect(document.querySelector('.cr-report')).toBeNull()
  expect(evaluate().hasAttribute('disabled')).toBe(true)
  await user.click(screen.getByRole('button',{name:/2028/}))
  expect(evaluate().hasAttribute('disabled')).toBe(false)
})

it('T03 · 合规页切换 2025、2026、2028，小规模季度风险及链接随所属期更新',async()=>{
  const user = visit()
  await user.selectOptions(identity(),'cn-small-llc')
  await user.click(screen.getByRole('checkbox',{name:/小规模季度销售额/}))
  for (const [period,expected,absent] of [
    ['2025-12-31','含本数免征','达到则全额计税'],
    ['2026-01-01','达到则全额计税','含本数免征'],
    ['2028-01-01','30万元起征点和1%减征政策待核实','达到则全额计税'],
  ]) {
    fireEvent.change(date(),{target:{value:period}})
    expect(document.querySelector('.cr-report')).toBeNull()
    await user.click(evaluate())
    expect(report().textContent).toContain(expected)
    expect(report().textContent).not.toContain(absent)
    if(period==='2026-01-01'){
      expect(report().querySelector('a[href*="c5247434"]')).toBeTruthy()
      expect(report().querySelector('a[href*="c5237365"]')).toBeTruthy()
    }
  }
})

it('matches identity, jurisdiction, day and relevant scenarios, and preserves intentional cross-border choices',async()=>{
  const user = visit()
  await user.selectOptions(identity(),'us-resident')
  expect(jurisdiction().value).toBe('US-CA')
  await user.selectOptions(jurisdiction(),'US-WA')
  await user.click(screen.getByRole('checkbox',{name:/华州遗产/}))
  fireEvent.change(date(),{target:{value:'2026-06-30'}})
  await user.click(evaluate())
  expect(report().textContent).toContain('$3,076,000')
  expect(report().textContent).toContain('橙灯')
  fireEvent.change(date(),{target:{value:'2026-07-01'}})
  await user.click(evaluate())
  expect(report().textContent).toContain('$3,000,000')
  expect(report().textContent).not.toContain('$3,076,000')
  await user.selectOptions(identity(),'cn-investor')
  expect(jurisdiction().value).toBe('CN-MAINLAND')
  expect(screen.queryByRole('checkbox',{name:/华州遗产/})).toBeNull()
  await user.selectOptions(jurisdiction(),'US-CA')
  expect(screen.getByText(/跨境组合/)).toBeTruthy()
  expect(screen.getByRole('button',{name:/清空已选（0）/})).toBeTruthy()
  await user.click(evaluate())
  expect(report().textContent).toContain('中美双重管辖')
  await user.selectOptions(identity(),'eu-individual')
  expect(jurisdiction().value).toBe('EU-UK')
  fireEvent.change(date(),{target:{value:'2027-04-06'}})
  expect(screen.getByRole('button',{name:/2027/}).getAttribute('aria-pressed')).toBe('true')
  await user.click(evaluate())
  expect(report().textContent).toContain('£500,000')
})

it('links a red finding to the official catalog and library, filters details and exports the full record',async()=>{
  const user = visit()
  await user.click(screen.getByRole('button',{name:'园区公司私卡收款'}))
  expect(identity().value).toBe('cn-small-llc')
  expect(jurisdiction().value).toBe('CN-PARK')
  expect(screen.getByLabelText('当前条件').textContent).toContain('#?identity=cn-small-llc')
  expect(screen.getByLabelText('当前条件').textContent).toContain('cn-private-card')
  expect(document.querySelector('.cr-report')).toBeNull()
  await user.click(evaluate())
  const panel = within(report())
  expect(panel.getByText('存在实质法律/税务风险')).toBeTruthy()
  const first = panel.getAllByRole('article')[0]
  expect(first.textContent).toContain('红灯')
  expect(first.textContent).toContain('合规整改与留证清单')
  const rule = riskRules.find(r=>r.id==='cn-private-card')!
  const external = first.querySelector('a[target="_blank"]')!
  expect(external.getAttribute('href')).toBe(sources.find(s=>s.id===rule.sourceIds[0])!.url)
  expect(external.getAttribute('rel')).toContain('noreferrer')
  expect(first.querySelector('a[href^="/library?id="]')?.getAttribute('href')).toBe('/library?id='+rule.relatedEntryIds[0])
  const toggle = within(first).getByRole('button')
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  await user.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  await user.selectOptions(panel.getByLabelText('筛选风险等级'),'low')
  expect(first.classList.contains('cr-filtered')).toBe(true)
  const print = vi.spyOn(window,'print').mockImplementation(()=>{})
  await user.click(panel.getByRole('button',{name:/打印/}))
  expect(print).toHaveBeenCalledOnce()
  expect(report().querySelectorAll('.cr-notice')).toHaveLength(2)
  await user.click(panel.getByRole('button',{name:'复制 Markdown 报告'}))
  const md = await navigator.clipboard.readText()
  expect(md.split(mandatoryDisclaimer)).toHaveLength(3)
  expect(md).toContain(rule.title)
  expect(md).toContain(external.getAttribute('href'))
  expect(md).toContain(window.location.origin+'/library?id=')
  expect(md).toContain('cn-shareholder-loan')
})

it('accepts share links without treating them as consent and exposes a selectable fallback on clipboard denial',async()=>{
  const user = visit('/compliance?identity=us-smllc-foreign&jurisdiction=US-DE&year=2025&scenarios=us-5472,us-5472,cn-fake-invoice')
  expect(date().value).toBe('2025-12-29')
  expect(screen.getByRole<HTMLInputElement>('checkbox',{name:/Form 5472/}).checked).toBe(true)
  expect(document.querySelector('.cr-report')).toBeNull()
  await user.click(evaluate())
  expect(report().textContent).toContain('$25,000')
  vi.spyOn(navigator.clipboard,'writeText').mockRejectedValue(new Error('denied'))
  await user.click(screen.getByRole('button',{name:'复制 Markdown 报告'}))
  const fallback = await screen.findByRole<HTMLTextAreaElement>('textbox',{name:'Markdown 报告'})
  expect(fallback.readOnly).toBe(true)
  expect(fallback.value.startsWith('> '+mandatoryDisclaimer)).toBe(true)
  expect(fallback.value.endsWith('> '+mandatoryDisclaimer)).toBe(true)
  fallback.focus()
  expect(fallback.selectionEnd-fallback.selectionStart).toBe(fallback.value.length)
  await user.click(screen.getByRole('button',{name:/清空已选/}))
  expect(document.querySelector('.cr-report')).toBeNull()
})

it('uses light and dark theme colors, keeps the top notice visible and folds only on screen for A4 printing',async()=>{
  // Vitest stubs CSS module imports. Exercise the production selectors in jsdom.
  const baseStyles = readFileSync('src/index.css','utf8')
  const styles = readFileSync('src/compliance.css','utf8')
  const sheet = document.createElement('style')
  sheet.textContent = baseStyles.replaceAll(/^@import.*$/gm,'') + styles
  document.head.append(sheet)
  try {
    const user = visit('/compliance?identity=eu-individual&jurisdiction=EU-FR&scenarios=eu-fr-3916')
    await user.click(evaluate())
    const notice = document.querySelector('.cr-banner')!
    const verdict = document.querySelector('.cr-verdict')!
    expect(getComputedStyle(notice).display).toBe('flex')
    const light = getComputedStyle(notice).backgroundColor
    const signal = getComputedStyle(verdict).borderTopColor
    document.documentElement.dataset.theme='dark'
    expect(getComputedStyle(notice).backgroundColor).not.toEqual(light)
    expect(getComputedStyle(verdict).borderTopColor).not.toEqual(signal)
    expect(report().textContent).toContain('31.4%')
    await user.selectOptions(screen.getByLabelText('筛选风险等级'),'critical')
    expect(getComputedStyle(document.querySelector('.cr-finding')!).display).toBe('none')
    // jsdom uses screen media. Apply only the matching CSSOM rules to simulate print.
    const rules = Array.from(sheet.sheet!.cssRules)
    const print = rules.flatMap(rule=>{
      if (!(rule instanceof CSSMediaRule)) return [rule.cssText]
      return rule.conditionText === 'print' ? Array.from(rule.cssRules,child=>child.cssText) : []
    })
    sheet.textContent = print.join('\n')
    expect(styles).toMatch(/@page compliance\s*\{size:A4 portrait/)
    expect(getComputedStyle(document.body).page).toBe('compliance')
    expect(getComputedStyle(notice).display).toBe('none')
    expect(getComputedStyle(document.querySelector('.cr-setup')!).display).toBe('none')
    for (const element of report().querySelectorAll('.cr-notice,.cr-finding,.cr-detail')) {
      expect(getComputedStyle(element).display).not.toBe('none')
    }
    expect(report().firstElementChild?.textContent).toBe(mandatoryDisclaimer)
    expect(report().lastElementChild?.textContent).toBe(mandatoryDisclaimer)
  } finally {
    sheet.remove()
  }
})
