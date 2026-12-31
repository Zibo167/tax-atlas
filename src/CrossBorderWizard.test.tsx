// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import CrossBorderWizard from './CrossBorderWizard'

afterEach(cleanup)
function open() {
  render(<MemoryRouter><CrossBorderWizard/></MemoryRouter>)
  return screen.getByRole('region',{name:'多国税务居民速判'})
}
const field = (label:string)=>screen.getByLabelText<HTMLInputElement>(label)
const edit = (el:HTMLElement,value:string)=>fireEvent.change(el,{target:{value}})
const year = (value:string)=>edit(screen.getByLabelText('所属纳税年度'),value)
const cn='中国停留天数', us='美国当年停留天数', prior='美国去年停留天数', prior2='美国前年停留天数'
const uk='英国停留天数'

it.each([[cn,'190'],[us,'120'],[prior,'150'],[prior2,'90'],[uk,'45']])(
  'D04 X13 · %s 输入不可能值不截断，暂停判断，恢复 T08', (label,original)=>{
    const panel=open()
    const el=field(label)
    expect(screen.getByLabelText<HTMLSelectElement>('所属纳税年度').value).toBe('2026')
    expect(el.value).toBe(original)
    for(const value of ['400','-1','','30.5','abc','1e2',' ']) {
      edit(el,value)
      expect(el.getAttribute('aria-invalid')).toBe('true')
      expect(panel.querySelector('.wizard-spt')).toBeNull()
      fireEvent.blur(el)
      expect(el.value).toBe(value)
      const error=document.getElementById(el.getAttribute('aria-describedby')!)
      expect(error?.textContent).toMatch(value==='400'?/最多 36[56] 天/:value.trim()?/整数/:/待填写/)
      expect(panel.textContent).toContain('已暂停')
      expect(panel.textContent).not.toMatch(/美国居民|中国居民|非居民初判|身份冲突|SPT 加权|未同时触发|W-8BEN|满 183 天|资本利得/)
    }
    edit(el,'0')
    expect(el.getAttribute('aria-invalid')).toBe('false')
    edit(el,original)
    expect(panel.textContent).toContain('中美居民身份冲突')
    expect(panel.textContent).toContain('SPT 加权 185 天')
    expect(panel.textContent).toContain('暂停个人 W-8BEN')
  })

it.each([
  ['2024',[prior,prior2,uk]], ['2025',[cn,us,prior2,uk]], ['2026',[cn,us,prior,uk]],
  ['2027',[cn,us,prior,prior2]], ['2028',[prior,prior2,uk]],
] as const)('D04 · %s 年按中国、美国三年及英国跨年税期分别校验 365 和 366 天',(selected,invalid)=>{
  const panel=open()
  year(selected)
  const fields=[cn,us,prior,prior2,uk]
  for(const label of fields) edit(field(label),'365')
  expect(panel.querySelector('[aria-invalid=true]')).toBeNull()
  for(const label of fields) edit(field(label),'366')
  expect(fields.filter(label=>field(label).getAttribute('aria-invalid')==='true')).toEqual(invalid)
  expect(panel.querySelector('.wizard-spt')).toBeNull()
  for(const label of invalid) edit(field(label),'365')
  expect(panel.querySelector('.wizard-spt')).toBeTruthy()
})

it('D04 · 切换年度重验原值，豁免或住所开关不绕过异常天数',()=>{
  const panel=open()
  year('2024')
  edit(field(us),'366')
  expect(panel.textContent).toContain('SPT 加权 431 天')
  year('2025')
  expect(field(us).value).toBe('366')
  expect(panel.textContent).toContain('2025 年最多 365 天')
  fireEvent.click(screen.getByLabelText('中国有住所'))
  fireEvent.click(screen.getByLabelText('F-1 前 5 年豁免'))
  expect(panel.querySelector('.wizard-spt')).toBeNull()
  expect(panel.textContent).not.toMatch(/IRC §871|中国居民|NRA/)
  year('2028')
  expect(panel.textContent).toContain('SPT 加权 431 天')
  expect(panel.textContent).toContain('IRC §871')
})
