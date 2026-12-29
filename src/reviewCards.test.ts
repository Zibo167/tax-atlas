import { expect, it } from 'vitest'
import { reviewCards } from './reviewCards'
import { library } from './studioModel'

it('keeps pitfalls and redlines with their source chapters in reading order', () => {
  const cards = reviewCards(library)
  expect(cards).toHaveLength(218)
  expect(cards.filter(card => card.redline)).toHaveLength(32)
  expect(cards.map(card => card.entry.id)).toEqual(library.flatMap(entry =>
    [...entry.nuancesAndPitfalls, ...entry.complianceRedlines ?? []].map(() => entry.id)))
  expect(cards.map(({ redline, label, body }) => redline ? body : '【' + label + '】' + body))
    .toEqual(library.flatMap(entry => [...entry.nuancesAndPitfalls, ...entry.complianceRedlines ?? []]))
})

it('uses the handbook jurisdictions, with federal and state cards together', () => {
  expect(reviewCards(library, 'T1')).toHaveLength(97)
  expect(reviewCards(library, 'ACC')).toHaveLength(43)
  expect(reviewCards(library, 'T4')).toHaveLength(28)
  const us = reviewCards(library, 'US')
  expect(us).toHaveLength(50)
  expect(new Set(us.map(card => card.entry.tier))).toEqual(new Set(['T2', 'T3']))
})

it('handles local drafts with unlabelled pitfalls or no cards', () => {
  const draft = { ...library[0], nuancesAndPitfalls: ['**核对**金额'], complianceRedlines: undefined }
  expect(reviewCards([draft])).toEqual([
    { entry: draft, label: '易错点', body: '**核对**金额', redline: false },
  ])
  expect(reviewCards([{ ...draft, nuancesAndPitfalls: [] }])).toEqual([])
})
