import { Bookmark } from 'lucide-react'
import type { Entry } from './data'
import type { Bookmarks } from './useBookmarks'

export function BookmarkButton({ entry, bookmarks }: { entry: Entry, bookmarks: Bookmarks }) {
  const active = bookmarks.ids.has(entry.id)
  return <button type="button" className="icon-btn bookmark-button" aria-pressed={active}
    title={active ? '取消收藏' : '收藏词条'} aria-label={'收藏词条：' + entry.title.replaceAll('**', '')}
    onClick={() => bookmarks.toggle(entry.id)}>
    <Bookmark size={18} fill={active ? 'currentColor' : 'none'} />
  </button>
}
