import { parseSafeJson } from './safeData'
import { useEffect, useState } from 'react'
import type { Entry } from './data'

const storageKey = 'taxatlas:bookmarks:v1'
// Failed writes must outlive the Library route, even if reads still return stale data.
let pending: Set<string> | undefined

function readBookmarks() {
  if (pending) return pending
  try {
    const saved: unknown = parseSafeJson(window.localStorage.getItem(storageKey) ?? '[]')
    if (Array.isArray(saved)) return new Set(saved.filter(id => typeof id === 'string'))
  } catch { /* Blocked storage or malformed JSON. */ }
  return new Set<string>()
}

export type Bookmarks = {
  ids: ReadonlySet<string>
  toggle: (id: string) => void
}

export function useBookmarks(entries: Entry[]): Bookmarks {
  const [saved, setSaved] = useState(readBookmarks)
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setSaved(readBookmarks())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  // Only count chapters that still exist, including local Studio drafts.
  const ids = new Set(entries.filter(entry => saved.has(entry.id)).map(entry => entry.id))
  function toggle(id: string) {
    if (!entries.some(entry => entry.id === id)) return
    const next = new Set(ids)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    try {
      // The user explicitly changed a bookmark. Only known IDs from the
      // in-memory set are written, so a malformed list can be rebuilt.
      window.localStorage.setItem(storageKey, JSON.stringify([...next]))
      pending = undefined
    } catch {
      pending = next
    }
    setSaved(next)
  }
  return { ids, toggle }
}
