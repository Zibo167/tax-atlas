// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { createElement, type ReactNode } from 'react'
import { library, parseEntries, toMarkdown, baseline, usByYear } from './studioModel'
import { maxImportBytes, parseSafeJson, safeCell, readImport, markdownText } from './safeData'
import { useAtlasState } from './studioState'
import { DataProvider } from './data'
import { KnowledgeEditor } from './StudioKnowledge'
import { loadComplianceDraft, saveComplianceDraft } from './complianceParams'
import { normalizeInput } from './engines/complianceEngine'
import { buildComplianceMarkdown } from './complianceReport'
import { assessCompliance } from './engines/complianceEngine'
import { ownerReport } from './planners/ownerReport'
import { ownerExample, calculateOwner } from './engines/cnOwnerCompanyEngine'
import { DraftScope, usePlannerDraft } from './planners/usePlannerDraft'
import { currentRelease, releaseInfo, releaseLabel } from './releaseInfo'
import { sourceById } from './policy'
import { plannerNames } from './catalog'
import Applicability from './planners/Applicability'

beforeAll(()=>{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:Reflect.get(globalThis,'jsdom').window.localStorage})
})
afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();vi.restoreAllMocks()})

it('T-11 · 入口禁用来源传递，隐私提醒覆盖两个分享入口',()=>{
  const html=readFileSync('index.html','utf8')
  expect(html).toContain('<meta name="referrer" content="no-referrer"')
  for (const p of ['src/Compliance.tsx','src/Planners.tsx']) expect(readFileSync(p,'utf8')).toContain('请勿将真实个人敏感税号或财务隐私写入可分享链接')
})

it.each(['__proto__','constructor','prototype','nested.__proto__.x','constructor.prototype.limit'])(
  'T-11 · 深层及路径键 %s 均拒绝',key=>{
    const raw=JSON.stringify([{...library[0],legalFramework:{...library[0].legalFramework,[key]:{alert:true}}}])
    expect(()=>parseEntries(raw)).toThrow(/不安全/)
    expect(Reflect.has(Object.prototype,'alert')).toBe(false)
  })

it.each(['{','[]','null','{"entries":{}}','{"entries":[],"x":3}','[1e500]','['.repeat(30)+'0'+']'.repeat(30)])(
  'T-11 · 非法 JSON 或结构拒绝 %s',raw=>expect(()=>parseEntries(raw)).toThrow())

it('T-11 · 文件大小在读取前限制，粘贴按 UTF-8 字节数限制',async()=>{
  const text=vi.fn(async()=>'[]')
  await expect(readImport({name:'x.json',size:maxImportBytes+1,text} as unknown as File)).rejects.toThrow(/2 MiB/)
  await expect(readImport({name:'x.exe',size:2,text} as unknown as File)).rejects.toThrow()
  expect(text).not.toHaveBeenCalled()
  expect(()=>parseEntries('中'.repeat(720000))).toThrow(/过大/)
  await expect(readImport({name:'data.json',size:13,text:async()=>'not json'} as unknown as File)).rejects.toThrow()
  expect(()=>parseSafeJson('{"v":1e999}')).toThrow()
})

it('T-11 · 拒绝整批错误文件，保留存储，不在反馈网址传输草稿',async()=>{
  const saved=JSON.stringify({cn:{},us:{},entries:[{...library[0],title:'私有草稿',summary:'内部测算 12345678901'}]})
  localStorage.setItem('taxatlas:studio:v1',saved)
  render(<MemoryRouter><DataProvider><KnowledgeEditor/></DataProvider></MemoryRouter>)
  const href=screen.getByRole('link',{name:/GitHub Issue/}).getAttribute('href')!
  expect(decodeURIComponent(href)).not.toMatch(/私有草稿|内部测算|12345678901/)
  const text=async()=>JSON.stringify([library[0],{...library[1],title:42}])
  fireEvent.change(screen.getByLabelText('选择导入文件'),{target:{files:[{name:'data.json',size:128,text}]}})
  expect((await screen.findByRole('alert')).textContent).toContain('第 2 条')
  expect(localStorage.getItem('taxatlas:studio:v1')).toBe(saved)
})

it.each(['{"cn":{"__proto__":{}},"us":{},"entries":[]}','{"cn":{},"us":{},"entries":[],"cnRulesVersion":[]}',
  '{"cn":{},"us":{},"entries":[],"us2027":null}','bad JSON'])('T-11 · 异常本地存储禁止覆盖 %s',raw=>{
  const key='taxatlas:studio:v1'
  localStorage.setItem(key,raw)
  const {result}=renderHook(useAtlasState)
  expect(result.current.storageError).toContain('无法读取')
  act(()=>result.current.resetRules('cn'))
  expect(localStorage.getItem(key)).toBe(raw)
})

it('T-11 · 会话草稿异常时不自动回写默认值',()=>{
  const key='test:main'
  sessionStorage.setItem(key,'{"value":"wrong"}')
  const {result}=renderHook(()=>usePlannerDraft('main',{value:1}),{
    wrapper:({children}:{children:ReactNode})=>createElement(DraftScope.Provider,{value:'test'},children),
  })
  expect(result.current[0].value).toBe(1)
  act(()=>result.current[1]({value:3}))
  expect(sessionStorage.getItem(key)).toBe('{"value":"wrong"}')
  const c='taxatlas:compliance:v1'
  sessionStorage.setItem(c,'{"input":{"prototype":{}}}')
  expect(loadComplianceDraft()).toBeUndefined()
  saveComplianceDraft({input:normalizeInput({identity:'cn-employee',jurisdiction:'CN-MAINLAND',taxYear:2026}),incompleteDate:false})
  expect(sessionStorage.getItem(c)).toBe('{"input":{"prototype":{}}}')
})

it.each(['=2+2','+2','-3','@value','\tTab','\rReturn','  =2+2','\n=1','＝1'])('T-11 · 表格前缀防护 %j',value=>{
  expect(safeCell(value)).toBe("'"+value)
  expect(safeCell('合计 1+2')).toBe('合计 1+2')
})

it('T-11 · 用户自由文本转义与脱敏，机器备份仍可还原',()=>{
  const raw='=测试|[跳转](x)<tag>\n税号 123456789012345678'
  expect(markdownText(raw)).toContain('\\|\\[跳转\\]')
  expect(markdownText(raw)).not.toMatch(/\n|123456789012345678/)
  const backup=toMarkdown([{...library[0],title:raw}])
  expect(backup.split('## ')[1]).toMatch(/^'=测试\\\|/)
  expect(parseEntries(backup)[0].title).toBe(raw)
  const owner={...ownerExample,region:raw}
  const projection=calculateOwner(owner,baseline.cn)
  if(projection.status!=='ready') throw new Error(projection.status)
  const report=ownerReport(owner,projection,baseline.cn,false)
  expect(report.markdown).not.toContain('123456789012345678')
  expect(report.markdown).toContain('\\|')
  const review=assessCompliance({identity:'us-smllc-foreign',jurisdiction:'US-DE',taxYear:2026})
  const md=buildComplianceMarkdown(review,'https://example.org/?private=987#credentials')
  expect(md).not.toMatch(/private|credentials/)
  expect(report.markdown).toContain(releaseLabel)
  expect(md).toContain(releaseLabel)
})

it('T-11 · 版本与美国年度引用可解析',()=>{
  expect(releaseInfo).toMatchObject({version:'v3.1.0',built:'2026-12-31',reviewed:'2026-12-31',
    rules:['CN 2026.2','CN-OWNER-2026.1','US 2026.4','US 2027.1']})
  expect(currentRelease.version).toContain(releaseInfo.version)
  for (const id of ['us-irs-2027','us-irs-2027-retirement','us-irs-2027-hsa']) {
    expect(usByYear[2027].sourceIds).toContain(id)
    expect(sourceById(id).contentReviewedAt).toBeTruthy()
  }
})

it.each(Object.keys(plannerNames))('T-11 · %s 五项适用范围随税年和草稿更新',tool=>{
  const show=(year:number,draft:boolean)=><Applicability tool={tool} year={year} draft={draft} paused={false} simulation={false}/>
  const {container,rerender}=render(show(2026,false))
  expect(container.querySelectorAll('dt')).toHaveLength(5)
  expect(container.textContent).toContain('2026')
  if (tool.startsWith('us-')) {
    rerender(show(2027,true))
    expect(container.textContent).toContain('州税待核')
    expect(container.textContent).toContain('2027')
  } else rerender(show(2026,true))
  expect(container.textContent).toContain('本地草稿')
})
