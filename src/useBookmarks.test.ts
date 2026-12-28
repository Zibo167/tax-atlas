// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { library } from './studioModel'
import { useBookmarks } from './useBookmarks'

const key = 'taxatlas:bookmarks:v1'
const [first, second] = library

beforeAll(() => {
  const environment = Reflect.get(globalThis, 'jsdom')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: environment.window.localStorage })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

it('counts only available chapters and follows changes from other tabs without writing on load', () => {
  localStorage.setItem(key, JSON.stringify([first.id, first.id, 'missing', null, 2, second.id]))
  const write = vi.spyOn(Storage.prototype, 'setItem')
  const { result, rerender } = renderHook(entries => useBookmarks(entries), { initialProps: library })
  expect(result.current.ids).toEqual(new Set([first.id, second.id]))
  rerender([first])
  expect(result.current.ids).toEqual(new Set([first.id]))
  expect(write).not.toHaveBeenCalled()
  localStorage.clear()
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: null })))
  expect(result.current.ids.size).toBe(0)
})

it.each(['{', '{"id":"unknown"}'])('recovers from malformed bookmark data %s', raw => {
  localStorage.setItem(key, raw)
  const { result } = renderHook(() => useBookmarks(library))
  expect(result.current.ids.size).toBe(0)
  expect(localStorage.getItem(key)).toBe(raw)
  act(() => result.current.toggle(first.id))
  expect(localStorage.getItem(key)).toBe(JSON.stringify([first.id]))
})

it('keeps unsaved bookmarks across route changes and persists them on the next successful edit', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => { throw new Error('blocked') })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota') })
  const initial = renderHook(() => useBookmarks(library))
  act(() => initial.result.current.toggle(first.id))
  expect(initial.result.current.ids.has(first.id)).toBe(true)
  initial.unmount()
  expect(localStorage.getItem(key)).toBeNull()
  const { result } = renderHook(() => useBookmarks(library))
  expect(result.current.ids.has(first.id)).toBe(true)
  act(() => result.current.toggle(second.id))
  expect(localStorage.getItem(key)).toBe(JSON.stringify([first.id, second.id]))
})
