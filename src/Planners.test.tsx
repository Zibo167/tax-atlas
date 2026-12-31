// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { plannerNames } from './catalog'
import { DataProvider } from './data'
import Planners from './Planners'
import './planners/SmartDiagnostic'
import './planners/China'
import './planners/OwnerCompany'

beforeAll(()=>{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:Reflect.get(globalThis,'jsdom').window.localStorage})
  HTMLElement.prototype.getBoundingClientRect=()=>new DOMRect(0,0,480,300)
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}})
})
afterEach(()=>{
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
})

function History() {
  const navigate=useNavigate()
  const {pathname,search}=useLocation()
  return <>
    <output aria-label="地址">{pathname+search}</output>
    <button onClick={()=>navigate(-1)}>后退</button>
    <button onClick={()=>navigate(1)}>前进</button>
  </>
}
function open(path:string) {
  return render(<MemoryRouter initialEntries={[path]}>
    <DataProvider><Planners/><History/></DataProvider>
  </MemoryRouter>)
}

it.each(['/planners','/planners?scope=business','/planners?tool='])('D05 X02 · %s 缺省直达、刷新与历史导航',async path=>{
  const verifyDefault=async()=>{
    expect(await screen.findByRole('heading',{name:'智能综合评估'})).toBeTruthy()
    expect(document.querySelector('.cash-pair')?.textContent).toContain('21,680')
    expect(screen.getByLabelText('地址').textContent).toBe(path)
  }
  const first=open(path)
  await verifyDefault()
  first.unmount()
  open(path)
  await verifyDefault()
  fireEvent.click(screen.getByRole('link',{name:'工资与年终奖'}))
  expect(await screen.findByText('当前方案个税')).toBeTruthy()
  fireEvent.click(screen.getByText('后退'))
  await verifyDefault()
  fireEvent.click(screen.getByText('前进'))
  expect(await screen.findByText('当前方案个税')).toBeTruthy()
  expect(screen.getByLabelText('地址').textContent).toBe('/planners?tool=cn-salary-bonus'+
    (path.includes('business')?'&scope=business':''))
})

it.each(['unknown-qa-3','constructor','__proto__','cn-owner','us-equity-comp-old',' '])(
  'D05 X02 · 未登记的工具或疑似别名 “%s” 只显示 12 项真实目录，刷新仍不挂载计算器',id=>{
    const path='/planners?tool='+encodeURIComponent(id)
    const first=open(path)
    for(const pass of ['直接访问','刷新']) {
      if(pass==='刷新') {
        first.unmount()
        open(path)
      }
      expect(screen.getByLabelText('地址').textContent).toBe(path)
      expect(screen.getByRole('heading').textContent).toBe('未找到该测算工具（'+id+'）')
      const links=within(screen.getByRole('navigation',{name:'全部测算工具'})).getAllByRole('link')
      expect(links).toHaveLength(12)
      expect(links.map(a=>[a.textContent,a.getAttribute('href')])).toEqual(
        Object.entries(plannerNames).map(([tool,name])=>[name,'/planners?tool='+tool]))
      expect(screen.getByRole('link',{name:'返回首页'}).getAttribute('href')).toBe('/')
      expect(document.querySelector('.tool-name,.smart-summary,.metrics,.tool-layout,.owner-table')).toBeNull()
      expect(document.body.textContent).not.toMatch(/21,680|节税|¥/)
      expect(sessionStorage.length).toBe(0)
    }
  })

it('D05 X02 V11 · 错链到有效工具，保留专区，后退与前进恢复正确页面，再次直达老板工具',async()=>{
  const bad='/planners?tool=unknown-qa-3&scope=business'
  const good='/planners?tool=cn-owner-company&scope=business'
  open(bad)
  expect(screen.getByRole('link',{name:'返回专区'}).getAttribute('href')).toBe('/business')
  fireEvent.click(screen.getByRole('link',{name:plannerNames['cn-owner-company']}))
  const owner=async()=>{
    expect(await screen.findByRole('heading',{name:plannerNames['cn-owner-company']})).toBeTruthy()
    expect(screen.getByLabelText('地址').textContent).toBe(good)
    expect(document.querySelector('.owner-table')).toBeTruthy()
  }
  await owner()
  fireEvent.click(screen.getByText('后退'))
  expect(await screen.findByRole('heading',{name:/未找到该测算工具/})).toBeTruthy()
  expect(screen.getByLabelText('地址').textContent).toBe(bad)
  expect(document.querySelector('.owner-table,.smart-summary,.metrics')).toBeNull()
  fireEvent.click(screen.getByText('前进'))
  await owner()
  cleanup()
  open(good)
  await owner()
})

it('D01 · 老板工具的现金净调整 J 仍接受合法负数并更新现金',async()=>{
  open('/planners?tool=cn-owner-company')
  const adjustment=await screen.findByLabelText<HTMLInputElement>(/现金净调整 J/)
  const cash=()=>document.querySelector('[data-line="cash"] td')!.textContent
  const before=cash()
  fireEvent.change(adjustment,{target:{value:'-50000'}})
  fireEvent.blur(adjustment)
  expect(adjustment.value).toBe('-50000')
  expect(adjustment.getAttribute('aria-invalid')).toBe('false')
  expect(cash()).not.toBe(before)
  expect(cash()).not.toMatch(/待补充|待复核/)
})
