// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { DataProvider } from './data'
import { library, baseline } from './studioModel'
import { useAtlasState } from './studioState'
import { useBookmarks } from './useBookmarks'
import { readComplianceParams } from './complianceParams'
import { buildAudienceCatalog, forAudience } from './audienceCatalog'
import { smartPresets } from './planners/smartPresets'
import { SmartSnapshots } from './planners/SmartSnapshots'

const catalog = buildAudienceCatalog()
const bookmarks = 'taxatlas:bookmarks:v1'
const studio = 'taxatlas:studio:v1'
const snapshots = 'taxatlas:smart-snapshots:v1'
const saved = ['cn-prac-iit-annual-filing', 'cn-acc-cas14-revenue', 'cn-iit-bonus-equity']

beforeEach(() => {
  // Node may supply its own Storage. Only touch this test's isolated jsdom origin.
  vi.stubGlobal('localStorage', Reflect.get(globalThis, 'jsdom').window.localStorage)
  vi.stubGlobal('scrollTo', vi.fn())
})
afterEach(() => {
  cleanup()
  for (const key of [bookmarks, studio, 'atlas.theme']) localStorage.removeItem(key)
  window.sessionStorage.removeItem(snapshots)
  vi.unstubAllGlobals()
})

function openRoute(path: string, zonesEnabled = true) {
  return render(<MemoryRouter initialEntries={[path]}><DataProvider><App zonesEnabled={zonesEnabled}/></DataProvider></MemoryRouter>)
}

it('preserves every existing deep link and identity without transferring any financial input', () => {
  for (const item of catalog) {
    const {kind, id, href} = item
    if (kind === 'entries') expect(href).toBe('/library?entry=' + id)
    if (kind === 'tables') expect(href).toBe('/library?entry=' + id + '#rates')
    if (kind === 'tools') expect(href).toBe('/planners?tool=' + id)
    if (kind === 'comparison') expect(href).toBe('/compare?tab=' + id)
    if (kind === 'profiles') {
      expect(href).toBe('/compliance?identity=' + id)
      const search = new URL(href, 'https://example.test').search
      expect(readComplianceParams(search, '').identity).toBe(id)
      expect(readComplianceParams('', '#' + search).identity).toBe(id)
    }
  }
})

it.each(catalog.filter(row => row.kind === 'comparison'))('activates the original tab at $href', ({href, title}) => {
  const {container} = openRoute(href)
  expect(container.querySelector('.compare-tabs [aria-current=page]')?.textContent).toBe(title)
})

it.each(['sources','expiry','changelog'])('restores the Studio tab at /studio?tab=%s', async tab => {
  const {container} = openRoute('/studio?tab=' + tab)
  await screen.findByRole('navigation', {name:'维护中心'})
  expect(container.querySelector('.ps-tabs [aria-current=page]')?.getAttribute('href')).toBe('/studio?tab=' + tab)
})

it.each(['cn-iit-bonus-equity', 'cn-vat-2026-core'])('reads the existing table in context for %s', id => {
  const table = catalog.find(row => row.kind === 'tables' && row.id === id)!
  const {container} = openRoute(table.href)
  expect(container.querySelector('#entry-title')?.textContent).toBe(library.find(e => e.id === id)?.title)
  expect(container.querySelector('#rates')?.textContent).toContain(table.title)
})

it('restores the accounting filter and the original query route', () => {
  const view = openRoute('/library?group=ACC')
  expect(screen.getByLabelText<HTMLSelectElement>('司法辖区').value).toBe('ACC')
  view.unmount()
  openRoute('/library?q=年终奖')
  expect(screen.getByLabelText<HTMLInputElement>('搜索知识库').value).toBe('年终奖')
  expect(screen.getByLabelText('检索流').textContent).toContain('年终奖')
})

it('falls back to the original navigation, bookmark alias, overrides and session snapshot without rewriting storage', () => {
  const draft = { ...library[0], id:'draft-local', title:'测试草稿 Q73' }
  const patch = JSON.stringify({
    cn:{'annualBonusSeparate.enabled':false}, us:{'federal.standardDeduction.single':19123}, entries:[draft],
  })
  const session = JSON.stringify([smartPresets[0].input])
  localStorage.setItem(bookmarks, JSON.stringify(saved))
  localStorage.setItem(studio, patch)
  localStorage.setItem('atlas.theme', 'dark')
  window.sessionStorage.setItem(snapshots, session)

  const state = renderHook(useAtlasState)
  const {entries, cn, us, storageError} = state.result.current
  expect(storageError).toBeNull()
  expect(cn.annualBonusSeparate.enabled).toBe(false)
  expect(us.federal.standardDeduction.single).toBe(19123)
  expect(baseline.cn.annualBonusSeparate.enabled).toBe(true)
  const view = buildAudienceCatalog(entries)
  for (const scope of ['business','personal'] as const) {
    const ids = forAudience(view, scope).filter(row => row.kind === 'entries').map(row => row.id)
    expect(ids).toContain(saved[2])
    expect(ids).not.toContain(draft.id)
    const restored = forAudience(view, scope, false)
    expect(restored.filter(r => r.kind === 'entries').map(r => r.id)).toEqual(entries.map(e => e.id))
    expect(restored.filter(r => r.kind === 'tools')).toEqual(catalog.filter(r => r.kind === 'tools'))
  }
  const {container} = openRoute('/library?bookmarks=1&id=' + saved[2], false)
  expect(container.querySelector('#entry-title')?.textContent).toBe(library.find(e => e.id === saved[2])?.title)
  const links = container.querySelectorAll('nav[aria-label="主导航"] a[href^="/"]')
  expect([...links].map(a => a.getAttribute('href'))).toEqual(['/','/library','/compare','/planners','/compliance','/studio'])
  expect(screen.getByRole('button', {name:/仅看收藏/}).textContent).toContain('(3)')
  render(<SmartSnapshots input={smartPresets[1].input} rules={cn} onRestore={vi.fn()}/>)
  expect(screen.getByRole('button', {name:'恢复快照 1'})).toBeTruthy()
  expect(window.sessionStorage.getItem(snapshots)).toBe(session)
  expect(localStorage.getItem(snapshots)).toBeNull()
  expect(localStorage.getItem(bookmarks)).toBe(JSON.stringify(saved))
  expect(localStorage.getItem(studio)).toBe(patch)
  expect(localStorage.getItem('atlas.theme')).toBe('dark')
})

it('round-trips a shared bookmark and a custom parameter through their original keys', () => {
  localStorage.setItem(bookmarks, JSON.stringify(saved))
  function useSavedAtlas() {
    const data = useAtlasState()
    return {data, saved:useBookmarks(data.entries)}
  }
  const first = renderHook(useSavedAtlas)
  act(() => first.result.current.saved.toggle(saved[2]))
  expect(first.result.current.saved.ids).toEqual(new Set(saved.slice(0,2)))
  act(() => first.result.current.saved.toggle(saved[2]))
  act(() => first.result.current.data.editRule('us', 'federal.standardDeduction.single', 19123))
  first.unmount()
  const reloaded = renderHook(useSavedAtlas).result.current
  expect(reloaded.saved.ids).toEqual(new Set(saved))
  // The existing hook enumerates retained IDs in library order, then appends the toggled ID.
  const retained = library.filter(e => saved.slice(0,2).includes(e.id)).map(e => e.id)
  expect(JSON.parse(localStorage.getItem(bookmarks)!)).toEqual([...retained, saved[2]])
  expect(reloaded.data.us.federal.standardDeduction.single).toBe(19123)
  expect(reloaded.data.usDraft && !reloaded.data.cnDraft).toBe(true)
  expect(JSON.parse(localStorage.getItem(studio)!).cnRulesVersion).toBe(baseline.cn.version)
})
