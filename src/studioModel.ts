import { checkSize, parseSafeJson, markdownText } from './safeData'
import { releaseLabel } from './releaseInfo'
import { draftLabel, type SimulationMode } from './engines/ruleResolver'
import cnTax from '../data/knowledge/cn-tax.json'
import cnAccounting from '../data/knowledge/cn-accounting.json'
import usTax from '../data/knowledge/us-tax.json'
import euCrossborder from '../data/knowledge/eu-crossborder.json'
import rawCn from '../data/rules/cn-2026.json'
import us from '../data/rules/us-2026.json'
import us2027 from '../data/rules/us-2027.json'
import directory from '../data/sources.json'
import { plannerNames } from './catalog'
import { smartDefaults } from './smartDefaults'

const cn = { ...rawCn, simulationMode: 'official' as SimulationMode, smartPlanning: { ...smartDefaults, ...rawCn.smartPlanning } }
export type CnRules = typeof rawCn & { simulationMode?: SimulationMode; smartPlanning: Partial<typeof smartDefaults> }
export type UsRules = typeof us
export type Region = 'cn' | 'us'

export interface EntryLegalFramework {
  taxpayer: string
  taxBaseAndFormula: string
  timingAndFiling: string
}

export interface EntryRateTable {
  caption: string
  columns: string[]
  rows: string[][]
}

export interface EntryWorkedCase {
  title: string
  facts: string
  calculation: string
  takeaway: string
}

// Drafts created before v2 have no chapter metadata or structured reference material.
export interface Entry {
  id: string
  tier: string
  jurisdiction: string
  domain: string
  chapter?: string
  subChapter?: string
  category: string
  taxType: string
  title: string
  englishTerms: string[]
  docNumber: string
  status: string
  effectiveFrom: string
  effectiveTo: string | null
  tags: string[]
  sourceIds: string[]
  summary: string
  legalFramework?: EntryLegalFramework
  rateTable?: EntryRateTable
  keyRules: string[]
  nuancesAndPitfalls: string[]
  workedCases?: EntryWorkedCase[]
  complianceRedlines?: string[]
  linkedCalculator: string | null
  relatedIds: string[]
  journalEntries?: { scenario: string; lines: {side: string; account: string; amount: string}[] }[]
  taxBookDiffs?: { item: string; accounting: string; tax: string; diffType: string; adjustment: string }[]
}
export const sources = directory.sources
export const annualSources = directory.annualSources
export const usByYear = { 2026: us, 2027: us2027 }
export type UsYear = keyof typeof usByYear
export function ruleBase<K extends Region>(region: K, year = 2026): (typeof baseline)[K] {
  if (region === 'us' && year !== 2026 && year !== 2027) throw new Error('美国税年尚未收录')
  return (region === 'us' && year === 2027 ? us2027 : baseline[region]) as (typeof baseline)[K]
}
export const baseline = { cn, us }
export const library: Entry[] = [
  ...cnTax.entries, ...cnAccounting.entries, ...usTax.entries, ...euCrossborder.entries,
]
export const officialById = new Map(library.map(e => [e.id, e]))

export function daysLeft(date: string, now = new Date()) {
  // Compare calendar days in the user's time zone without DST or partial-day rounding.
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return (Date.parse(date) - today) / 86_400_000
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false
  const ms = Date.parse(value)
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value)
}

function isObject(item: unknown): item is Record<string, unknown> {
  return item !== null && typeof item === 'object' && !Array.isArray(item)
}

function requiredFields(value: unknown, keys: string[]) {
  return isObject(value) && keys.every(k => typeof value[k] === 'string' && value[k].trim())
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(v => typeof v === 'string')
}

const entryKeys = new Set([
  'id','tier','jurisdiction','domain','chapter','subChapter','category','taxType','title','englishTerms',
  'docNumber','status','effectiveFrom','effectiveTo','tags','sourceIds','summary','legalFramework','rateTable',
  'keyRules','nuancesAndPitfalls','workedCases','complianceRedlines','linkedCalculator','relatedIds',
  'journalEntries','taxBookDiffs',
])
function onlyKeys(row:unknown,fields:string[]) {
  return isObject(row) && Object.keys(row).every(key=>fields.includes(key))
}

function isRateTable(value: unknown): value is EntryRateTable {
  if (!isObject(value) || !onlyKeys(value,['caption','columns','rows']) || !requiredFields(value, ['caption'])) return false
  const { columns, rows } = value
  return isStringArray(columns) && columns.length > 0 && Array.isArray(rows) && rows.length > 0 &&
    rows.every(row => isStringArray(row) && row.length === columns.length)
}

export function validateEntry(e: unknown): asserts e is Entry {
  if (!isObject(e) || !requiredFields(e, [
    'id', 'tier', 'jurisdiction', 'domain', 'category', 'taxType', 'title', 'status', 'summary',
  ])) throw new Error('请填写词条 ID、分类、主题、标题、状态及摘要')
  if (!Object.keys(e).every(key=>entryKeys.has(key)) || String(e.id).length>128 ||
      ['__proto__','constructor','prototype'].includes(String(e.id))) throw new Error('包含异常字段或不安全的词条编号')
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(String(e.id))) throw new Error('ID 仅支持英文字母、数字、短横线及下划线，并以字母或数字开头')
  if (!['T1', 'T2', 'T3', 'T4'].includes(String(e.tier))) throw new Error('请选择 T1 至 T4 梯队')
  if (!validDate(e.effectiveFrom) || (e.effectiveTo !== null && (!validDate(e.effectiveTo) || e.effectiveTo < e.effectiveFrom))) {
    throw new Error('请检查生效及到期日期，采用 YYYY-MM-DD 格式')
  }
  if (typeof e.docNumber !== 'string' || (e.linkedCalculator !== null &&
    (typeof e.linkedCalculator !== 'string' || !Object.hasOwn(plannerNames, e.linkedCalculator)))) {
    throw new Error('请检查发文字号及关联计算器字段')
  }
  for (const key of ['englishTerms', 'tags', 'sourceIds', 'keyRules', 'nuancesAndPitfalls', 'relatedIds']) {
    if (!isStringArray(e[key])) throw new Error(key + ' 应为字符串数组')
  }
  for (const key of ['chapter', 'subChapter']) {
    if (e[key] !== undefined && typeof e[key] !== 'string') throw new Error(key + ' 应为文本')
  }
  if (e.complianceRedlines !== undefined && !isStringArray(e.complianceRedlines)) {
    throw new Error('合规红线应为字符串数组')
  }
  if (e.legalFramework !== undefined && (!onlyKeys(e.legalFramework,['taxpayer','taxBaseAndFormula','timingAndFiling']) ||
      !requiredFields(e.legalFramework, ['taxpayer', 'taxBaseAndFormula', 'timingAndFiling']))) {
    throw new Error('请补全适用主体、计税依据与公式、时间与申报')
  }
  if (e.rateTable !== undefined && !isRateTable(e.rateTable)) {
    throw new Error('请检查速查表标题、表头及数据，确保每行与表头列数一致且单元格为文本')
  }
  if (e.workedCases !== undefined && (!Array.isArray(e.workedCases) || !e.workedCases.every(c =>
    onlyKeys(c, ['title', 'facts', 'calculation', 'takeaway']) && requiredFields(c, ['title', 'facts', 'calculation', 'takeaway']),
  ))) {
    throw new Error('请补全案例标题、已知条件、演算步骤与实务结论')
  }
  if (Array.isArray(e.sourceIds) && e.sourceIds.some(id => !sources.some(s => s.id === id))) {
    throw new Error('来源编号须在官方来源目录中')
  }
  if (e.journalEntries !== undefined && (!Array.isArray(e.journalEntries) || !e.journalEntries.every(j =>
    onlyKeys(j, ['scenario','lines']) && requiredFields(j, ['scenario']) && Array.isArray(j.lines) && j.lines.length &&
    j.lines.every((l: unknown) => isObject(l) && ['借', '贷'].includes(String(l.side)) && onlyKeys(l, ['side', 'account', 'amount']) && requiredFields(l, ['side', 'account', 'amount'])),
  ))) throw new Error('请补全分录场景、借贷方向、科目与金额')
  if (e.taxBookDiffs !== undefined && (!Array.isArray(e.taxBookDiffs) || !e.taxBookDiffs.every(d =>
    onlyKeys(d, ['item', 'accounting', 'tax', 'diffType', 'adjustment']) && requiredFields(d, ['item', 'accounting', 'tax', 'diffType', 'adjustment']),
  ))) throw new Error('请补全差异事项、两种口径、差异类型及调整方向')
}

// Normalize only editable form values. Preserve nested material verbatim on save.
export function cleanEntryDraft(entry: Entry): Entry {
  const clean = { ...entry }
  for (const key of ['chapter', 'subChapter'] as const) {
    if (entry[key]?.trim()) clean[key] = entry[key].trim()
    else delete clean[key]
  }
  for (const key of ['keyRules', 'nuancesAndPitfalls', 'tags', 'englishTerms', 'relatedIds', 'complianceRedlines'] as const) {
    if (entry[key]) clean[key] = entry[key].map(s => s.trim()).filter(Boolean)
  }
  return clean
}

export function downloadFile(filename: string, content: string) {
  const type = filename.endsWith('.json') ? 'application/json' : 'text/markdown'
  const url = URL.createObjectURL(new Blob([content + '\n'], { type: type + ';charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Markdown backups keep complete editable JSON blocks so nested journal lines survive a round trip.
export function toMarkdown(entries: Entry[]) {
  return '# TaxAtlas · 财税知识库\n\n' + releaseLabel + '\n\n本地备份含完整原始数据，请勿公开。\n\n' + entries.map(e =>
    '## ' + markdownText(e.title) + '\n\n```json\n' + JSON.stringify(e, null, 2) + '\n```',
  ).join('\n\n') + '\n'
}

export function parseEntries(raw: string): Entry[] {
  checkSize(raw)
  const text = raw.trim()
  const blocks = [...text.matchAll(/^```json[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gim)]
  if (blocks.length && blocks.length !== [...text.matchAll(/^```json\b/gim)].length) {
    throw new Error('Markdown 中存在未闭合的 JSON 代码块')
  }
  const rows: Entry[] = []
  const ids = new Set<string>()
  for (const part of blocks.length ? blocks.map(b => b[1]) : [text]) {
    let input = parseSafeJson(part)
    if (isObject(input) && 'entries' in input) {
      if (!Array.isArray(input.entries) || !onlyKeys(input,['entries','dataset','tier','title','releaseLabel']) ||
        Object.entries(input).some(([k,v])=>k!=='entries' && typeof v!=='string')) throw new Error('词条文件结构异常')
      input = input.entries
    }
    for (const entry of Array.isArray(input) ? input : [input]) {
      try {
        if (rows.length>=1000) throw new Error("单次导入不得超过 1000 条")
        validateEntry(entry)
        if (ids.has(entry.id)) throw new Error('ID 重复 ' + entry.id)
        ids.add(entry.id)
        rows.push(entry)
      } catch (error) {
        throw new Error('第 ' + (rows.length + 1) + ' 条 · ' + (error as Error).message)
      }
    }
  }
  if (!rows.length) throw new Error('文件中没有词条')
  return rows
}

export function mergeEntries(drafts: Entry[], incoming: Entry[]) {
  const all = new Map(drafts.map(e => [e.id, e]))
  for (const e of incoming) {
    if (JSON.stringify(e) === JSON.stringify(officialById.get(e.id))) all.delete(e.id)
    else all.set(e.id, e)
  }
  return [...all.values()]
}

export type Scalar = number | boolean | string
type Patch = Record<string, Scalar>

// Only expose independent parameters. Adjacent bounds and derived values are rebuilt on edit.
export function parameters(source: unknown, parent = ''): Patch {
  const fields: Patch = {}
  if (!isObject(source) && !Array.isArray(source)) return fields
  for (const [k, v] of Object.entries(source)) {
    if (['min', 'quickDeduction', 'cliffThresholds', 'taxYear',
      'sourceIds', 'ltcgTreatedAsOrdinary', 'nraEstateTaxTopRate', 'vatLevyRate2026'].includes(k)) continue
    const path = parent ? parent + '.' + k : k
    if (typeof v === 'number' || typeof v === 'boolean' || (k === 'effectiveTo' && parent.startsWith('expiringPolicies.'))) {
      fields[path] = v
    } else if (v && typeof v === 'object') Object.assign(fields, parameters(v, path))
  }
  return fields
}

const originals = { cn: parameters(cn), us: parameters(us), us2027: parameters(us2027) }
const originalFields = (region: Region, year: number) => originals[region === 'us' && year === 2027 ? 'us2027' : region]

export function ruleVersion(region: Region, rules: CnRules | UsRules, draft: boolean) {
  const actual = parameters(rules)
  const defaults = originalFields(region, rules.taxYear)
  const changes = Object.entries(defaults).filter(([key, value]) => actual[key] !== value)
    .map(([key, value]) => key + ' ' + value + ' → ' + actual[key])
  const source = changes.length ? '用户自定义 · 已自定义 · ' + changes.join('、') :
    draft ? '本地草稿 · 参数与本站整理版一致' : '站内内置 · 本站整理版'
  const today = new Date().toISOString().slice(0,10)
  const endDates = Object.keys(actual).filter(key => key.endsWith('.effectiveTo') && actual[key] !== defaults[key])
  const warning = endDates.some(key => String(actual[key]) < today) ? ' · 自定义期限已过期，请复核适用期' :
    endDates.length ? ' · 自定义日期仅供模拟，法定期限按分项依据复核' : ''
  return rules.id + ' · ' + rules.taxYear + ' 年 · ' + source + warning +
    ('simulationMode' in rules && rules.simulationMode === 'assume_extension' ? ' · ' + draftLabel : '')
}

export function isFraction(path: string) {
  return /\.amt\.rate(26|28)$/.test(path) ||
    /(rate|rateCap|ratio|discount|wht|factor|underOneMonth|oneMonthToOneYear|overOneYear|nraCapitalGainsUsTax|standardPercentDeduction)(2026)?$/i.test(path)
}

function applyChanges(rules: object, defaults: Patch, patch: Patch) {
  for (const [path, value] of Object.entries(patch)) {
    if (!Object.hasOwn(defaults, path) || typeof defaults[path] !== typeof value) throw new Error('规则字段无效')
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) throw new Error('请输入有效的非负数')
      if (path === 'states.NY.recapturePhaseInBand' && value === 0) throw new Error('回补过渡区间须大于零')
      if (isFraction(path) && value > 1) throw new Error('比例范围为 0 至 1')
      if (/(Months|Years|Days)$/.test(path) && (!Number.isInteger(value) || value < 1)) throw new Error('时间长度须为正整数')
    }
    if (typeof value === 'string' && !validDate(value)) throw new Error('无效的到期日期')
    const keys = path.split('.')
    const last = keys.pop()!
    let obj = rules as Record<string, unknown>
    for (const k of keys) obj = obj[k] as Record<string, unknown>
    obj[last] = value
  }
}

type Bracket = { min: number; max: number | null; rate: number; quickDeduction?: number }

function normalizeBrackets(node: unknown) {
  if (Array.isArray(node) && node[0] && 'min' in Object(node[0])) {
    const brackets: Bracket[] = node
    for (const [index, row] of brackets.entries()) {
      if (!index) continue
      const prev = brackets[index - 1]
      if (prev.max === null || prev.max <= prev.min) throw new Error('每档上限须大于前一档上限')
      row.min = prev.max
      if (prev.quickDeduction !== undefined) {
        if (row.rate < prev.rate) throw new Error('累进税率不得低于前一档税率')
        row.quickDeduction = Number((prev.quickDeduction + row.min * (row.rate - prev.rate)).toFixed(8))
      }
    }
  } else if (isObject(node)) Object.values(node).forEach(normalizeBrackets)
}

const expiryLinks: Record<string, string> = {
  'exp-cn-bonus': 'annualBonusSeparate',
  'exp-cn-indbiz': 'individualBusiness',
  'exp-cn-smallvat': 'smallScaleVat',
  'exp-cn-slpe': 'smallLowProfitEnterprise',
}

export function activeRules<K extends Region>(region: K, patch: Patch, year = 2026): (typeof baseline)[K] {
  const rules = structuredClone(ruleBase(region, year))
  applyChanges(rules, originalFields(region, year), patch)
  normalizeBrackets(rules)
  if ('annualBonusSeparate' in rules) {
    const bonus = rules.annualBonusSeparate
    const holding = rules.propertyAndInvestment.aShareDividendRates
    const housing = rules.propertyAndInvestment.secondHandHousing
    housing.vatLevyRate2026 = housing.vatLevyRate
    const smart = rules.smartPlanning
    if (smart.lowIncomeMax >= smart.middleIncomeMax || smart.middleIncomeMax >= smart.highIncomeMax) {
      throw new Error('各收入层上限须依次递增')
    }
    if (smart.housingFundMinRate > smart.housingFundMaxRate) throw new Error('公积金缴存比例下限不得高于上限')
    if (smart.personalHouseMinDeedRate > smart.personalHouseMaxDeedRate) throw new Error('个人购房契税下限不得高于上限')
    if (smart.landValueTaxBrackets.some((b, i, all) => i > 0 && b.rate < all[i - 1].rate)) {
      throw new Error('土地增值税税率不得低于前一档税率')
    }
    if (holding.shortHoldingMonths >= holding.mediumHoldingMonths) throw new Error('中期持股月数须大于短期持股月数')
    bonus.cliffThresholds = bonus.monthlyBrackets.flatMap(b => b.max === null ? [] : [b.max * 12])
    for (const policy of rules.expiringPolicies) {
      const key = expiryLinks[policy.id] as keyof CnRules
      const section = rules[key]
      if (typeof section === 'object' && 'effectiveTo' in section) {
        // Old drafts could end the small-scale regime during its historical window.
        const start = key === 'smallScaleVat' ? rules.smallScaleVat.historical.effectiveFrom : section.effectiveFrom
        if (start > policy.effectiveTo) throw new Error('到期日不得早于生效日')
        section.effectiveTo = policy.effectiveTo
      } else if (policy.id === 'exp-cn-equity') {
        rules.propertyAndInvestment.equityIncentiveEffectiveTo = policy.effectiveTo
      } else if (policy.id === 'exp-cn-hainan-15') {
        rules.smartPlanning.hainanEffectiveTo = policy.effectiveTo
      }
    }
  } else {
    const c = rules.federal.contributionLimits
    if (c.rothSingleStart >= c.rothSingleEnd || c.rothJointStart >= c.rothJointEnd ||
        c.iraCoveredSingleStart >= c.iraCoveredSingleEnd || c.iraCoveredJointStart >= c.iraCoveredJointEnd)
      throw new Error('MAGI 递减区间上限须大于起点')
    const nra = rules.nraInvestment
    nra.nraEstateTaxTopRate = nra.nraEstateTaxBrackets.at(-1)!.rate
  }
  return rules
}

export function withParameter(region: Region, patch: Patch, path: string, value: Scalar, year = 2026) {
  const next = { ...patch, [path]: value }
  if (value === originalFields(region, year)[path]) delete next[path]
  return next
}
