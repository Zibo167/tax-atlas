// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { act, cleanup, configure, renderHook, fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { DataProvider } from './data'
import { baseline, ruleVersion } from './studioModel'
import { plannerNames } from './catalog'
import { useAtlasState } from './studioState'
import { plannerKey } from './planners/usePlannerDraft'
import { smartPresets } from './planners/smartPresets'

// Load the real lazy route and its chart dependencies during collection, outside timed interactions.
import './Planners'
import './planners/China'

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

it('V01/V02 starts without a gate and follows the salary task through the shared article and directory',async()=>{
  const {container}=visit()
  expect(screen.getByRole('textbox',{name:'全站搜索'})).toBeTruthy()
  expect(container.querySelectorAll('.entrances article')).toHaveLength(2)
  expect(container.querySelector('.entrances a[href*="cn-owner-company"]')?.textContent).toBe('老板与企业')
  fireEvent.click(container.querySelector('.entrances a[href="/personal"]')!)
  expect(container.querySelectorAll('.topic')).toHaveLength(8)
  fireEvent.click(container.querySelector('.task-links a[href*="cn-salary-bonus"]')!)
  await screen.findByText('建议年终奖')
  expect(document.querySelector('.tool-chart svg.recharts-surface')).toBeTruthy()
  const salary=screen.getByLabelText(/年薪总额（含奖金）/)
  const metrics=container.querySelector('.metrics')!.textContent
  change(salary,'487321')
  expect(container.querySelector('.metrics')!.textContent).not.toEqual(metrics)
  fireEvent.click(link('年终奖与股权激励解读'))
  expect(container.querySelector('article h2')!.textContent).toContain('年终奖')
  fireEvent.click(container.querySelector('[data-source="cn-2016-101"] .source-record')!)
  await screen.findByRole('heading',{name:'官方来源 · 1'})
  expect(container.querySelector('.ps-list article code')!.textContent).toBe('cn-2016-101')
})

it('V03 shows real VAT, accounting and compliance links, preserving all identities when sorted',async()=>{
  const {container}=visit('/business')
  expect(container.querySelectorAll('.topic')).toHaveLength(11)
  expect(container.querySelector('.task-links a[href*="cn-vat-2026-core"]')).toBeTruthy()
  expect(container.querySelector('.task-links a[href*="topic=B6"]')).toBeTruthy()
  fireEvent.click(link('增值税速查表'))
  expect(container.querySelector('#rates table')).toBeTruthy()
  fireEvent.click(link('企业与经营'))
  fireEvent.click(link('企业自查'))
  const select = await screen.findByLabelText<HTMLSelectElement>('经营 / 纳税身份')
  expect(select.options).toHaveLength(14)
  expect(select.querySelector('optgroup')!.label).toBe('企业与经营主体')
  expect(select.value).toBe('cn-sole-prop')
  for(const id of ['cn-general-llc','cn-employee']) {
    change(select,id)
    expect(select.value).toBe(id)
  }
})

it('V03/V11 honors explicit identity over scope',async()=>{
  visit('/compliance?identity=cn-small-llc&scope=personal')
  expect((await screen.findByLabelText<HTMLSelectElement>('经营 / 纳税身份')).value).toBe('cn-small-llc')
})

it.each(['personal','business'])('V04 retains five tabs and warns about personal-only findings for %s',audience=>{
  visit('/compare?tab=wizard&scope='+audience)
  const tabs=within(screen.getByRole('navigation',{name:'对比主题'})).getAllByRole('link')
  expect(tabs).toHaveLength(5)
  expect(tabs[0].getAttribute('href')).toContain(audience==='personal'?'jurisdiction':'accounting')
  expect(screen.getByText(/不得直接作为企业税务居民/)).toBeTruthy()
})

it('V05/V22 keeps one shared version and one bookmark across both audiences',()=>{
  const key='taxatlas:bookmarks:v1'
  const shared='cn-iit-bonus-equity'
  const saved=['cn-acc-payroll-sharebased','cn-iit-comprehensive',shared]
  localStorage.setItem(key,JSON.stringify(saved))
  const {container}=visit('/library?entry='+shared+'&scope=personal')
  const citation=()=>container.querySelector('[data-source="cn-2016-101"] .source-link')!.outerHTML
  const mark=()=>container.querySelector('article .bookmark-button')!
  const original=citation()
  expect(mark().getAttribute('aria-pressed')).toBe('true')
  scope('企业与经营')
  expect(citation()).toEqual(original)
  fireEvent.click(mark())
  scope('个人与家庭')
  expect(mark().getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(mark())
  expect(JSON.parse(localStorage.getItem(key)!).sort()).toEqual(saved.sort())
})

it('V06/V07/V09 preserves query and visible invalid filters and clears stale groups on recovery',()=>{
  const {container}=visit('/library?scope=personal&q=年终奖&group=T1&topic=P1&year=2026')
  const input=screen.getByLabelText<HTMLInputElement>('搜索知识库')
  scope('企业与经营')
  expect(input.value).toBe('年终奖')
  expect((screen.getByLabelText('适用年度') as HTMLSelectElement).value).toBe('2026')
  fireEvent.click(screen.getByRole('button',{name:/专区主题 · 工资与薪酬/}))
  change(input,'TaxAtlas无结果样本Q73')
  expect(container.querySelector('.entry-card,.atlas-hits,.entry')).toBeNull()
  fireEvent.click(button('扩大到全站'))
  fireEvent.click(button('清除筛选'))
  expect(input.value).toBe('TaxAtlas无结果样本Q73')
  change(input,'增值税法')
  expect(container.querySelector('.atlas-hits')).toBeTruthy()
  expect(container.querySelector('.entry-card')).toBeTruthy()
})

it('V06 keeps the hero query through each zone and shows the correct task on return',()=>{
  const {container}=visit('/personal')
  const box=()=>screen.getByRole<HTMLInputElement>('textbox',{name:'全站搜索'})
  change(box(),'年终奖')
  expect(container.querySelector('.results a[href*="cn-salary-bonus"]')).toBeTruthy()
  for(const name of ['企业与经营','全部','个人与家庭']) {
    scope(name)
    expect(box().value).toBe('年终奖')
    if(name==='企业与经营') expect(container.querySelector('.results a[href*="cn-acc-payroll-sharebased"]')).toBeTruthy()
  }
  expect(container.querySelector('.results a[href*="cn-salary-bonus"]')).toBeTruthy()
})

it.each(Object.entries(plannerNames))('V11/V29 opens the original calculator %s on cold start',async(id,name)=>{
  const {container}=visit('/planners?tool='+id)
  await waitFor(()=>expect(container.querySelector('.tool-name h2')?.textContent).toBe(name))
  expect(container.querySelector('.suite-tabs a[aria-current]')?.getAttribute('href')).toBe('/planners?tool='+id)
})

it('V10/V12/V24/V25/V28 keeps the same numbers, year and basis across navigation without putting amounts in links',async()=>{
  const {container}=visit('/planners?tool=cn-entity-switch&scope=personal')
  const revenue=()=>screen.findByLabelText<HTMLInputElement>(/全年不含税销售额元/)
  const year=()=>screen.getByLabelText<HTMLSelectElement>('增值税所属年度')
  change(await revenue(),'784639')
  change(year(),'2025')
  const values=()=>[...container.querySelectorAll('.metrics,.rule-changes,.tool-layout+aside')].map(el=>el.textContent)
  const before=values()
  expect(before[1]).toContain('个体户')
  fireEvent.click(button('切换深色模式'))
  expect((await revenue()).value).toBe('784639')
  fireEvent.click(link('企业与经营'))
  fireEvent.click(container.querySelector('.task-links a[href*="cn-entity-switch"]')!)
  expect((await revenue()).value).toBe('784639')
  expect(year().value).toBe('2025')
  expect(values()).toEqual(before)
  expect(localStorage.getItem('taxatlas:studio:v1')).toBeNull()
  expect(JSON.stringify(localStorage)).not.toContain('784639')
  expect(container.querySelector('a[href*="784639"]')).toBeNull()
  const copy=vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:copy}})
  fireEvent.click(button('复制工具链接'))
  await screen.findByText('链接已复制')
  expect(copy).toHaveBeenCalledWith(location.origin+'/planners?tool=cn-entity-switch&scope=business')
  fireEvent.click(link('工资与年终奖'))
  expect((await screen.findByLabelText<HTMLInputElement>(/年薪总额（含奖金）/)).value).toBe('320000')
})

it('V12 remembers a monthly assessment independently of the annual comparison',async()=>{
  visit('/planners?tool=cn-entity-switch&scope=business')
  change(await screen.findByLabelText('申报周期与测算范围'),'monthly')
  change(screen.getByLabelText('所属期'),'7')
  change(screen.getByLabelText(/当月不含税销售额/),'93456')
  fireEvent.click(link('工资与年终奖'))
  await screen.findByText('建议年终奖')
  fireEvent.click(link('经营身份选择'))
  expect((await screen.findByLabelText<HTMLInputElement>(/当月不含税销售额/)).value).toBe('93456')
  expect(screen.getByLabelText<HTMLSelectElement>('所属期').value).toBe('7')
})

const storage='taxatlas:studio:v1'
it.each([{usTaxYear:2025},{usRulesVersion:'obsolete'}])('V23 protects incompatible historical storage on edits and resets %j',metadata=>{
  const raw=JSON.stringify({cn:{},us:{'federal.standardDeduction.single':19123},entries:[],...metadata})
  localStorage.setItem(storage,raw)
  const {result}=renderHook(useAtlasState)
  expect(result.current.storageError).toContain('版本或期间不兼容')
  expect(result.current.usDraft).toBe(false)
  act(()=>result.current.editRule('us','federal.standardDeduction.single',19999))
  act(()=>result.current.resetRules('us'))
  expect(localStorage.getItem(storage)).toBe(raw)
})

it('V23 distinguishes legacy edits and built-ins with a year and a rule ID',()=>{
  localStorage.setItem(storage,JSON.stringify({cn:{},us:{'federal.standardDeduction.single':19123},entries:[]}))
  const {result}=renderHook(useAtlasState)
  const text=ruleVersion('us',result.current.us,result.current.usDraft)
  for(const field of [baseline.us.id,'2026 年','用户自定义','19123']) expect(text).toContain(field)
  expect(ruleVersion('cn',baseline.cn,false)).toContain('站内内置')
})

it('V24 isolates the original snapshot slots from automatic drafts and permanent storage',async()=>{
  const snapshot='taxatlas:smart-snapshots:v1'
  const saved=JSON.stringify([smartPresets[0].input])
  window.sessionStorage.setItem(snapshot,saved)
  visit('/planners?tool=cn-smart-diagnostic')
  fireEvent.click(await screen.findByRole('button',{name:'恢复快照 1'}))
  const key=plannerKey('cn-smart-diagnostic',baseline.cn)+':input'
  expect(JSON.parse(window.sessionStorage.getItem(key)!)).toEqual(smartPresets[0].input)
  expect(window.sessionStorage.getItem(snapshot)).toBe(saved)
  expect(localStorage.getItem(key)).toBeNull()
  expect(localStorage.getItem(snapshot)).toBeNull()
})

it('V26/V27 provides all mobile links, ignores shortcuts while editing and restores focus after Escape',()=>{
  visit()
  fireEvent.click(button('主菜单'))
  expect(within(screen.getByRole('navigation',{name:'主导航'})).getAllByRole('link').length).toBeGreaterThanOrEqual(8)
  for (const tag of ['input','select','textarea']) {
    const field=document.body.appendChild(document.createElement(tag))
    fireEvent.keyDown(field,{key:'/'})
    fireEvent.keyDown(field,{key:'k',ctrlKey:true})
    expect(screen.queryByRole('dialog')).toBeNull()
    field.remove()
  }
  fireEvent.click(button('主菜单'))
  const trigger=button('全站搜索')
  trigger.focus()
  fireEvent.keyDown(trigger,{key:'/'})
  const dialog=screen.getByRole('dialog')
  expect(document.activeElement).toBe(within(dialog).getByRole('textbox'))
  change(within(dialog).getByRole('textbox'),'财税[2016]101号')
  expect(dialog.querySelector('a[href*="cn-iit-bonus-equity"]')).toBeTruthy()
  fireEvent.keyDown(dialog,{key:'Escape'})
  expect(document.activeElement).toBe(trigger)
})

it('V06/V09 shares removable filters in zone suggestions and global search',()=>{
  const {container}=visit('/personal')
  fireEvent.click(button('筛选 +'))
  change(screen.getByLabelText('适用年度'),'2026')
  change(screen.getByLabelText('专区主题'),'P1')
  change(screen.getByRole('textbox',{name:'全站搜索'}),'年终奖')
  scope('企业与经营')
  expect(container.querySelector('.filter-chips')?.textContent).toContain('2026')
  fireEvent.click(button('全站搜索'))
  const dialog=within(screen.getByRole('dialog'))
  expect(dialog.getByRole<HTMLInputElement>('textbox').value).toBe('年终奖')
  fireEvent.click(dialog.getByRole('button',{name:/专区主题 · 工资与薪酬/}))
  change(dialog.getByRole('textbox'),'TaxAtlas无结果样本Q73')
  expect(dialog.queryByRole('link')).toBeNull()
  fireEvent.click(dialog.getByRole('button',{name:'清除筛选'}))
  change(dialog.getByRole('textbox'),'增值税法')
  expect(dialog.getAllByRole('link').length).toBeGreaterThan(0)
})

it('V12 keeps independently edited salary fields in different tools, even after route changes',async()=>{
  visit('/planners?tool=cn-entity-switch')
  const entity=()=>screen.findByLabelText<HTMLInputElement>(/已有税前年薪/)
  const side=()=>screen.findByLabelText<HTMLInputElement>(/全年工资薪金/)
  change(await entity(),'387651')
  fireEvent.click(link('副业汇算清缴'))
  expect((await side()).value).toBe('96000')
  change(await side(),'123789')
  fireEvent.click(link('经营身份选择'))
  expect((await entity()).value).toBe('387651')
  fireEvent.click(link('副业汇算清缴'))
  expect((await side()).value).toBe('123789')
  expect(JSON.stringify(localStorage)).not.toMatch(/387651|123789/)
})

it('V23 flags an expired legacy policy by its stable ID without modifying the stored date',()=>{
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-29T00:00:00Z'))
  const legacy=JSON.stringify({cn:{'expiringPolicies.0.effectiveTo':'2025-12-31'},us:{},entries:[]})
  localStorage.setItem(storage,legacy)
  const {result}=renderHook(useAtlasState)
  const {cn,cnDraft}=result.current
  expect(cn.expiringPolicies.find(p=>p.id==='exp-cn-bonus')?.effectiveTo).toBe('2025-12-31')
  expect(ruleVersion('cn',cn,cnDraft)).toContain('自定义期限已过期')
  expect(localStorage.getItem(storage)).toBe(legacy)
})

it('DEF-V3-01 renders both real chart tools across lazy route changes',async()=>{
  const {container}=visit('/planners?tool=cn-salary-bonus')
  await screen.findByText('建议年终奖')
  expect(container.querySelector('.tool-chart svg.recharts-surface')).toBeTruthy()
  fireEvent.click(link('经营身份选择'))
  await screen.findByText('公司最优净到手')
  expect(screen.getByText('年销售额与各路径净到手')).toBeTruthy()
  expect(container.querySelector('.tool-chart svg.recharts-surface')).toBeTruthy()
})

it('DEF-V3-02 consumes the opening slash, including repeated and split text events, then submits the exact query',async()=>{
  const user=userEvent.setup()
  visit()
  expect(fireEvent.keyDown(document.body,{key:'/'})).toBe(false)
  const field=within(screen.getByRole('dialog')).getByRole<HTMLInputElement>('textbox')
  expect(document.activeElement).toBe(field)
  const insertSlash=()=>fireEvent(field,new InputEvent('beforeinput',{
    bubbles:true,cancelable:true,inputType:'insertText',data:'/',
  }))
  expect(insertSlash()).toBe(false)
  expect(fireEvent.keyDown(field,{key:'/',repeat:true})).toBe(false)
  fireEvent.keyUp(field,{key:'/'})
  expect(field.value).toBe('')
  expect(insertSlash()).toBe(true)
  await user.keyboard('年终奖{Enter}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByLabelText<HTMLInputElement>('搜索知识库').value).toBe('年终奖')
})

it('DEF-V3-02 accepts literal slashes when editing, including a second press inside the palette',async()=>{
  const user=userEvent.setup()
  visit()
  const home=screen.getByRole<HTMLInputElement>('textbox',{name:'全站搜索'})
  await user.type(home,'A/B')
  expect(home.value).toBe('A/B')
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.clear(home)
  button('全站搜索').focus()
  await user.keyboard('/')
  const field=within(screen.getByRole('dialog')).getByRole<HTMLInputElement>('textbox')
  expect(field.value).toBe('')
  await user.keyboard('/')
  expect(field.value).toBe('/')
  await user.keyboard('{Escape}')
  await user.keyboard('{Control>}k{/Control}')
  await user.keyboard('/')
  expect(within(screen.getByRole('dialog')).getByRole<HTMLInputElement>('textbox').value).toBe('/')
})

it.each([
  ['','cn-employee'], ['?scope=personal','cn-employee'], ['?scope=business','cn-sole-prop'],
  ['?scope=business&identity=cn-employee','cn-employee'],
  ['?scope=personal&identity=cn-general-llc','cn-general-llc'],
  ['?scope=business&identity=unknown','cn-sole-prop'],
  ['?scope=business#?identity=us-resident','us-resident'],
])('DEF-V3-03 resolves identity from %s without limiting the 14 choices',async(suffix,expected)=>{
  visit('/compliance'+suffix)
  const select=await screen.findByLabelText<HTMLSelectElement>('经营 / 纳税身份')
  expect(select.value).toBe(expected)
  expect(select.options).toHaveLength(14)
  const chosen=expected==='cn-employee'?'cn-general-llc':'cn-employee'
  change(select,chosen)
  fireEvent.click(button('2027优惠到期'))
  expect(select.value).toBe(chosen)
})

it.each(['business','personal'])('DEF-V3-04 filters real DTA rows, clears and opens the scoped lookup for %s',async audience=>{
  const {container}=visit('/compare?tab=dta&scope='+audience)
  const country=screen.getByLabelText('国家或地区')
  const category=screen.getByLabelText('协定类别')
  const keyword=screen.getByLabelText('协定关键词')
  const rows=()=>container.querySelectorAll('table.dta tbody tr')
  const check=(n:number)=>{
    expect(rows()).toHaveLength(n)
    expect(screen.getByRole('status').textContent).toContain(n+' / 13')
  }
  check(13)
  change(country,'英国')
  check(2)
  change(category,'美欧协定')
  check(1)
  expect(rows()[0].textContent).toContain('美国 ↔ 英国')
  change(keyword,'us-uk')
  check(1)
  change(keyword,'TaxAtlas无结果样本Q73')
  check(0)
  expect(screen.getByText(/没有符合条件的协定/)).toBeTruthy()
  fireEvent.click(button('清除筛选'))
  check(13)
  expect([country,category,keyword].map(el=>(el as HTMLInputElement).value)).toEqual(['','',''])
  change(category,'中美对照')
  check(1)
  fireEvent.click(link('双边协定预提税速查'))
  expect(screen.getByRole('heading',{name:'双边协定预提税速查'})).toBe(document.activeElement)
  expect(container.querySelector('.compare-tabs [aria-current]')?.getAttribute('href')).toContain('scope='+audience)
  fireEvent.click(link('双边税收协定'))
  check(13)
})

it.each(['给自己发工资还是分红','年终奖怎么发','公司分红'])('D06 ranks the same task links in all three search surfaces for %s',q=>{
  const {container,unmount}=visit('/')
  const input=screen.getByRole('textbox',{name:'全站搜索'})
  fireEvent.focus(input)
  change(input,q)
  const links=(selector:string)=>Array.from(document.querySelectorAll<HTMLAnchorElement>(selector),a=>a.getAttribute('href')).slice(0,3)
  const home=links('.results a')
  expect(home).toHaveLength(3)
  fireEvent.blur(input)
  fireEvent.keyDown(document,{key:'k',ctrlKey:true})
  expect(links('dialog .results a')).toEqual(home)
  expect(container.querySelector('dialog')).toBeTruthy()
  unmount()
  visit('/library?q='+encodeURIComponent(q))
  expect(links('.atlas-hits a')).toEqual(home)
  const box=screen.getByLabelText('搜索知识库')
  change(box,'TaxAtlas无结果样本Q73')
  expect(links('.atlas-hits a')).toEqual([])
  change(box,q)
  expect(links('.atlas-hits a')).toEqual(home)
})

it('D08 keeps both Dutch treaties and isolates company tests in the lookup',async()=>{
  const {container}=visit('/compare?tab=dta&scope=personal')
  change(await screen.findByLabelText('国家或地区'),'荷兰')
  const rows=container.querySelectorAll('table.dta tbody tr')
  expect(rows.length).toBe(2)
  expect(rows[1].textContent).toContain('美国 → 荷兰')
  expect(rows[1].textContent).toContain('US–NL')
  expect(rows[1].textContent).not.toMatch(/LOB|总部公司/)
  fireEvent.click(link('双边协定预提税速查'))
  const receiver=screen.getByLabelText('收款方居民国')
  const source=screen.getByLabelText('所得来源国')
  const checks=()=>container.querySelector('.wizard-checks')!.textContent!
  expect(container.textContent).toContain('13 对协定 · 14 个支付方向')
  expect(checks()).toContain('W-8BEN')
  change(source,'CN')
  expect(checks()).not.toContain('W-8BEN')
  change(source,'US')
  change(receiver,'NL')
  expect(checks()).toContain('个人')
  expect(checks()).not.toMatch(/荷兰实体|总部公司|LOB/)
  change(screen.getByLabelText('主体与持股比例'),'corp25Plus')
  expect(checks()).toMatch(/荷兰实体.*LOB.*总部公司.*W-8BEN-E/)
})

it('D09 shows periods, official bonus links and source records on the calculator',async()=>{
  const {container}=visit('/planners?tool=cn-salary-bonus')
  await screen.findByText('建议年终奖')
  const first=container.querySelector('.planner-references article')!
  expect(first.textContent).toMatch(/2023年第30号.*原文直链.*第一至三条.*原文未列起日.*2027-12-31/)
  expect(first.querySelector('a')!.href).toBe('https://fgk.chinatax.gov.cn/zcfgk/c102416/c5211524/content.html')
  expect(first.querySelector('.cta')!.getAttribute('href')).toBe('/studio?tab=sources&source=cn-2023-30')
})

it('D10 publishes release history and the rule manifest across public pages',async()=>{
  const {container}=visit('/studio?tab=changelog')
  await screen.findByText(/v3.0.1 \(2026-12-30\)/)
  const versions=Array.from(container.querySelectorAll('.ps-log h2'),v=>v.textContent)
  expect(versions.slice(0,2)).toEqual(['v3.0.1 (2026-12-30)','v3.0.0'])
  for(const el of ['main','footer.site-end']) expect(container.querySelector(el)?.textContent).toContain('CN 2026.2 / CN-OWNER-2026.1 / US 2026.4')
})

it('D09 keeps WA and CA official links separate from pending parameters and unreviewed topic pages',async()=>{
  const {container}=visit('/planners?tool=us-invest-tax')
  await screen.findByText('计算依据与适用期')
  const row=(id:string)=>container.querySelector('.planner-references a[href$="source='+id+'"]')!.closest('article')!
  expect(row('us-ca-ftb').querySelector('a')!.href).toContain('/2026-540-tax-rate-schedules.pdf')
  expect(row('us-wa-dor').textContent).toMatch(/82.87.040.*290,000 美元待复核/)
  expect(row('us-ny-dtf').textContent).toMatch(/专题入口.*2026 年州与市税表.*内容核验 待复核/)
  expect(row('us-ny-dtf').textContent).toContain('起日待核')
})
