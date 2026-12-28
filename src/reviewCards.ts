import { moduleId } from './libraryModules'
import type { Entry } from './studioModel'

export type ReviewGroup = '' | ReturnType<typeof moduleId>

export function reviewCards(entries: Entry[], group: ReviewGroup = '') {
  return entries.flatMap(entry => {
    if (group && moduleId(entry) !== group) return []
    const pitfalls = entry.nuancesAndPitfalls.map(text => {
      const heading = text.match(/^【([^】]+)】/)
      return {
        entry, redline: false, label: heading?.[1] ?? '易错点',
        body: text.slice(heading?.[0].length ?? 0),
      }
    })
    const redlines = (entry.complianceRedlines ?? []).map(body => ({
      entry, redline: true, label: '合规红线', body,
    }))
    return [...pitfalls, ...redlines]
  })
}
