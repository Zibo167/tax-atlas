import { tagsFor, type CatalogKind } from './audienceCatalog'
import { matrices, plannerNames } from './catalog'
import { comparisons, type Entry } from './data'
import { entryGroup, highlightRanges, matchSources, matchesText, rankedEntries, searchAtlas, tableEntries } from './libraryIndex'
import { treatyPairs } from './treaties'
import { moduleId } from './libraryModules'
import { filterKeys, scoped, type Scope } from './scope'
import type { entryTopics, toolTopics } from './audienceTags'
import { articlePolicies } from './audienceReferences'
import { sources } from './studioModel'

type Recommendations = {
  entries: (keyof typeof entryTopics)[]
  tools: (keyof typeof toolTopics)[]
}
type Task = Record<Exclude<Scope,'all'>, Recommendations>
const tasks = {
  年终奖: {
    personal: {entries:['cn-iit-bonus-equity','cn-prac-iit-annual-filing','cn-iit-comprehensive'], tools:['cn-salary-bonus','cn-smart-diagnostic']},
    business: {entries:['cn-acc-payroll-sharebased','cn-cit-deduction-caps','cn-iit-bonus-equity'], tools:['cn-salary-bonus']},
  },
  股东分红: {
    personal: {entries:['cn-iit-dividend-capital','cn-iit-property-equity-transfer','cn-iit-company-car-house-planning'], tools:['cn-property-invest','cn-owner-company']},
    business: {entries:['cn-ind-startup-lifecycle','cn-iit-dividend-capital','cn-acc-lt-equity-consolidation','cn-cit-core-income'], tools:['cn-entity-switch','cn-owner-company']},
  },
  薪酬: {
    personal:{entries:['cn-iit-dividend-capital','cn-iit-comprehensive','cn-cit-deduction-caps'], tools:['cn-owner-company','cn-entity-switch']},
    business:{entries:['cn-cit-deduction-caps','cn-ind-startup-lifecycle','cn-acc-payroll-sharebased'], tools:['cn-owner-company','cn-entity-switch']},
  },
  企业股息: {
    personal:{entries:['cn-cit-core-income','cn-acc-lt-equity-consolidation'], tools:[]},
    business:{entries:['cn-cit-core-income','cn-acc-lt-equity-consolidation'], tools:[]},
  },
  研发: {
    personal:{entries:['cn-cit-assets-rd'], tools:[]},
    business:{entries:['cn-cit-assets-rd'], tools:[]},
  },
} satisfies Record<string,Task>

function intent(query:string) {
  const q=query.normalize('NFKC').replace(/[\s?？、，,。]/g,'')
  // Only route short business questions. Full document references retain literal matching.
  if (q.length>42 || /第?\d+号|〔|〕/.test(q)) return
  const dividends=/分红|分配利润|利润分配|股息|红利|派息|分配股利|应付股利|分利润/.test(q)
  if (dividends && /企业股东|企业间|企业之间|企业收到|企业取得|公司股东为企业/.test(q)) return '企业股息'
  if (/年终奖|年末奖|年底双薪|全年一次性奖金|年尾奖/.test(q)) return '年终奖'
  if (/^老板[与和]企业|^经营者薪酬$/.test(q) ||
    /工资|薪酬|薪资|发薪|薪水|拿薪|开薪/.test(q) && (dividends || /老板|自己|股东|负责人|法人/.test(q))) return '薪酬'
  if (dividends && !/美国|香港|英国|德国|法国|爱尔兰|荷兰|美股|港股|基金|股票|上市/.test(q)) return '股东分红'
  if (/研发(?:费用|支出)?(?:怎么|如何)?加计扣除/.test(q)) return '研发'
}

type Guide = { title:string, to:string }
function routes(task:keyof typeof tasks, scope:Scope, query:string):Guide[] {
  const read=(id:keyof typeof entryTopics,title:string)=>({title,to:'/library?entry='+id})
  const owner={title:'自然人股东 · 老板与企业四方案，比较境内有限公司发薪与分红、个人实收和企业成本',to:'/planners?tool=cn-owner-company'}
  const entity={title:'主体未确定？先做经营身份选择，比较个人、个体户与公司',to:'/planners?tool=cn-entity-switch'}
  const corporate=read('cn-cit-core-income','居民企业股东 · 核对企业间股息免税条件，不得套用老板四方案模拟器')
  const payment=read('cn-ind-startup-lifecycle','公司利润分配 · 补亏、法定与任意公积金、分配决议、扣缴和应付股利分录')
  const individual=read('cn-iit-dividend-capital','自然人股东 · 非上市公司股息个税与代扣代缴，上市股票另核')
  const abroad=read('cn-cit-nonresident-wht','跨境股息 · 核对税收居民、受益所有人与协定')
  if (task==='企业股息') return [corporate,read('cn-acc-lt-equity-consolidation','企业持股 · 长期股权投资与合并报表')]
  if (task==='股东分红') {
    if (query.includes('跨境')) return [abroad,{title:'核查协定与支付方向',to:'/compare?tab=dta'}]
    return scope==='business' || /利润|应付股利/.test(query)
      ? [payment,owner,corporate,individual,abroad] : [individual,owner,corporate,payment,abroad]
  }
  if (task==='薪酬') return [owner,read('cn-cit-deduction-caps','合理薪酬税前扣除 · 实际任职与发放、扣缴及国税函〔2009〕3号'),entity]
  if (task==='研发') return [read('cn-cit-assets-rd','研发费用加计扣除 · 先核行业、期间、企业资格与费用归集，再选适用比例')]
  const pay=read('cn-acc-payroll-sharebased','企业发放年终奖 · 薪酬计提、支付与个税扣缴')
  const bonus={title:'工资与年终奖 · 个人单独计税与合并计税比较',to:'/planners?tool=cn-salary-bonus'}
  const rules=read('cn-iit-bonus-equity','全年一次性奖金适用条件与计税方法')
  return scope==='business' ? [pay,bonus,rules] : [bonus,rules,pay]
}

export function inScope(kind: CatalogKind, id: string, scope: Scope) {
  return scope === 'all' || tagsFor(kind,id).audiences.includes(scope)
}

function unique<T>(rows: T[], key: (row: T) => string) {
  return [...new Map(rows.map(row => [key(row), row])).values()]
}

export function duringYear(from: string | null, to: string | null, year: string) {
  return !year || (!!from && from.slice(0,4) <= year && (!to || to.slice(0,4) >= year))
}

export function filterEntries(entries: Entry[], params: URLSearchParams, bookmarks: ReadonlySet<string>) {
  const value = (key: string) => params.get(key) || ''
  const category = value('category'), group = value('group'), topic = value('topic')
  return entries.filter(e =>
    (value('bookmarks') !== '1' || bookmarks.has(e.id)) &&
    (!value('tier') || value('tier') === e.tier) &&
    (!group || moduleId(e) === group || entryGroup(e) === group) &&
    (!category || e.category === category || (category === '税会差异' && e.taxBookDiffs?.length) ||
      (category === '会计分录' && e.journalEntries?.length)) &&
    (!value('status') || value('status') === e.status) &&
    (!value('tag') || e.tags.includes(value('tag'))) &&
    (!topic || tagsFor('entries',e.id).topics.some(code => code === topic)) &&
    (duringYear(e.effectiveFrom, e.effectiveTo, value('year')) ||
      (Object.hasOwn(articlePolicies,e.id) && articlePolicies[e.id as keyof typeof articlePolicies]
        .some(rule=>rule.references.some(s=>duringYear(s.effectiveFrom,s.effectiveTo,value('year')))))))
}

// Scope is a view, never an authorization check. An exact reference and its
// explanations can cross the audience boundary. Keep explicit filters independent.
export function discover(entries: Entry[], query: string, scope: Scope, params = new URLSearchParams()) {
  const raw = query.trim()
  const q = /小规模/.test(raw) && /季度|一季|按季/.test(raw) && /30万|三十万|300000/.test(raw.replace(/[ ,，]/g,''))
    ? '小规模纳税人 季度30万' : raw
  const kind = params.get('kind')
  const show = (key: string) => !kind || key === kind
  const exact = (s: string) => !!q && highlightRanges(s, q).some(([a,b]) => a === 0 && b === s.length)
  const task = intent(q)
  const picks:Task|undefined = task && tasks[task]
  const recommended = (key: keyof Recommendations): string[] => !picks ? [] :
    scope === 'all' ? [...picks.personal[key], ...picks.business[key]] : picks[scope][key]
  const position = (ids: string[], id: string) => ids.includes(id) ? ids.indexOf(id) : 100
  const year = params.get('year') || ''
  const constrained = filterKeys.some(k => k !== 'kind' && k !== 'year' && params.get(k))
  const refs = new Set(entries.flatMap(e => e.sourceIds))
  const regulations = unique(q ? matchSources(q) : kind === '法规' ? sources : [], s => s.id)
    .filter(s => (!constrained || refs.has(s.id)) && duringYear(s.effectiveFrom,s.effectiveTo,year))
    .map(s => ({s, exact: exact(s.docNumber) || exact(s.title)}))
    .filter(({s,exact}) => exact || inScope('sources',s.id,scope))
    .sort((a,b) => Number(b.exact) - Number(a.exact) ||
      (b.s.effectiveFrom || '').localeCompare(a.s.effectiveFrom || ''))
  const exactRefs = new Set(regulations.filter(r => r.exact).map(r => r.s.id))
  const preferred = recommended('entries')
  const guides = !task || exactRefs.size || kind || year || filterKeys.some(k=>k!=='group' && params.get(k)) ||
    (params.get('group') && params.get('group')!=='T1') ? [] :
    routes(task,scope,q).map(g=>({...g,to:scoped(g.to,scope)}))
  const scores = new Map(rankedEntries(entries,q).map(({entry,score}) => [entry.id,score]))
  const knowledge = unique(entries,e => e.id).flatMap(e => {
    const direct = exact(e.title) || exact(e.docNumber || '') || e.sourceIds.some(s => exactRefs.has(s)) || (!!e.rateTable && exact(e.rateTable.caption))
    if (!direct && ((!inScope('entries',e.id,scope) && !preferred.includes(e.id)) || (!scores.has(e.id) && !preferred.includes(e.id)))) return []
    const rank = direct ? -1 : preferred.includes(e.id) ? preferred.indexOf(e.id) : 100 + (scores.get(e.id) ?? 0)
    return [{e,rank}]
  }).sort((a,b) => a.rank - b.rank || (q ? b.e.effectiveFrom.localeCompare(a.e.effectiveFrom) : 0))
    .map(r => r.e)

  const toolIds = recommended('tools')
  const rows = [comparisons.jurisdictionMatrix, comparisons.accountingMatrix, treatyPairs.map(t=>t.row), comparisons.vatLaw2026Diff]
  const tools = unique([
    ...searchAtlas([],q).tools,
    ...toolIds.map(id => ({title:plannerNames[id],to:'/planners?tool=' + id})),
    ...matrices.flatMap((tab,i) => matchesText(tab.name + tab.id + JSON.stringify(rows[i]),q)
      ? [{title:tab.name, to:'/compare?tab=' + tab.id}] : []),
  ], t => t.to).flatMap(t => {
    const id = t.to.split('=')[1]
    const type = t.to.startsWith('/compare') ? 'comparison' : 'tools'
    if (id==='cn-owner-company' && (task==='企业股息' || q.includes('跨境'))) return []
    if (id && !exact(t.title) && !toolIds.includes(id) && !inScope(type,id,scope)) return []
    if (id==='cn-owner-company') {
      if (year && year!=='2026') return []
      if (constrained && !entries.some(e=>tagsFor('entries',e.id).topics.some(code=>tagsFor('tools',id).topics.includes(code)))) return []
    } else if ((constrained || year) && !entries.some(e => e.linkedCalculator === id && !!id)) return []
    return [{title:t.title, to:scoped(t.to,scope), rank:exact(t.title) ? -1 : position(toolIds,id)}]
  }).sort((a,b) => a.rank - b.rank)
  const tables = tableEntries(knowledge).filter(e => exact(e.rateTable.caption) ||
    (inScope('tables',e.id,scope) && (!params.get('topic') || tagsFor('tables',e.id).topics.some(c => c === params.get('topic')))))

  return {
    guides,
    knowledge:show('解读') ? knowledge : [],
    regulations:show('法规') ? regulations.map(r => r.s) : [],
    tools:show('工具') && (q || kind) ? tools : [],
    tables:show('速查') ? tables : [],
  }
}
