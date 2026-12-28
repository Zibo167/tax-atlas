import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Rich } from './Search'
import { excerpt, searchLibrary } from './libraryIndex'
import { statutoryTaxes } from './libraryModules'
import { library } from './studioModel'

it.each(statutoryTaxes)('ranks the China tax chapter first for %s', tax => {
  const [first] = searchLibrary(library, tax)
  expect(first.tier).toBe('T1')
  expect(first.domain).toBe('tax')
  expect(first.taxType.split(' / ').some(label => label.startsWith(tax))).toBe(true)
})

it.each([
  ['第一编 中国流转税法', 'cn-vat-2026-core'],
  ['增值税（2/6', 'cn-vat-deemed-exempt'],
  ['进口货物由海关代征', 'cn-vat-2026-core'],
  ['缴税不延期', 'us-fed-1040-framework'],
  ['中国现行增值税税率与征收率全景速查表', 'cn-vat-2026-core'],
  ['常见易错特例', 'cn-vat-2026-core'],
  ['干姜/姜黄/玉米胚芽', 'cn-vat-2026-core'],
  ['临界点合规平滑测算', 'cn-cit-deduction-caps'],
  ['甲企业 2026 年初购入研发检测设备', 'cn-acc-deferred-tax'],
  ['14.75 万元', 'cn-cit-deduction-caps'],
  ['扩大 0% 长期资本利得免税空间', 'us-fed-invest-core'],
  ['无真实商业实质地拆分', 'cn-vat-2026-core'],
  ['wash sale', 'us-fed-loss-harvesting'],
  ['法释[2024]4号', 'cn-tax-dispute-criminal'],
  ['财税[2008]83号', 'cn-iit-company-car-house-planning'],
  ['车主固有费用', 'cn-iit-company-car-house-planning'],
  ['$13550', 'us-fed-invest-core'],
])('highlights %s in the original case and typography of its matching field', (q, id) => {
  const match = searchLibrary(library, q).find(e => e.id === id)!
  expect(match).toBeDefined()
  const html = renderToStaticMarkup(createElement(Rich, { value: match.title + ' ' + excerpt(match, q, 'global'), q }))
  expect(html).toContain('<mark>')
  expect(html).not.toContain('**')
  if (q === 'wash sale') expect(html).toContain('<mark>Wash Sale</mark>')
  if (q === '14.75 万元') expect(html).toContain('<strong><mark>14.75 万元</mark></strong>')
})

it('finds the smart diagnostic chapter and its cited sources across languages', () => {
  const [entry] = searchLibrary(library, 'Company Car 私车公用')
  expect(entry.id).toBe('cn-iit-company-car-house-planning')
  expect(entry.linkedCalculator).toBe('cn-smart-diagnostic')
  expect(entry.sourceIds).toEqual(expect.arrayContaining([
    'cn-caishui-2008-83', 'cn-caishui-2017-39', 'cn-caishui-2013-103', 'cn-caishui-2025-4',
  ]))
})

it('keeps the summary on cards for hits already in the title, chapter or document number', () => {
  const entry = library[0]
  for (const q of ['增值税法', entry.chapter!, '2023年第19号']) {
    expect(excerpt(entry, q)).toBe(entry.summary)
  }
  expect(excerpt(entry, '2023年第19号', 'global')).toContain('2023年第19号')
})

it('handles multi-field terms and literal punctuation', () => {
  const q = 'LTCG $1,717.50'
  const [entry] = searchLibrary(library, q)
  expect(entry.id).toBe('us-fed-invest-core')
  expect(excerpt(entry, q)).toContain('$1,717.50')
  expect(searchLibrary(library, 'LTCG unknownterm')).toEqual([])
  expect(searchLibrary(library, '.*')).toEqual([])
})

it('matches a rate across formatting without matching digits inside a larger rate', () => {
  const value = '13%、0.3%、**3**% 与 <b>3％</b>'
  const html = renderToStaticMarkup(createElement(Rich, { value, q: '3%' }))
  expect(html).toContain('13%、0.3%、')
  expect(html).toContain('<strong><mark>3</mark></strong>')
  expect(html).toContain('<mark>%</mark>')
  expect(html).toContain('&lt;b&gt;<mark>3％</mark>&lt;/b&gt;')
})
