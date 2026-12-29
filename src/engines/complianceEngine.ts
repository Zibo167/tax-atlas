import registry from '../../data/compliance/risk-rules.json'

export const disclaimerHeading = '重要免责声明（仅供参考）'
export const professionalReview = '必须经过执业税务师（CTA）、注册会计师（CPA / EA）或专业税法律师结合具体事实与主管税务机关现行口径独立判断'
export const noReliance = '绝不能直接利用本数据库的判断作为准绳'
export const disclaimerIntro = '本平台所有税法数据、风险评级与合规判断均仅供学习研究与初步自查参考，不构成任何形式的正式税务意见、会计审计结论或法律意见。任何付诸实践的申报、架构调整、筹划落地或税务争议应对，'
export const mandatoryDisclaimer = disclaimerHeading + '：' + disclaimerIntro + professionalReview + '，' + noReliance + '。'

export const identities = [
  {id:'cn-employee', label:'中国工薪个人', detail:'工资薪金 / 年终奖 / 股权激励', group:'个人身份'},
  {id:'cn-freelancer', label:'中国自由职业与独立顾问', detail:'劳务报酬 / 灵活经营', group:'个人身份'},
  {id:'cn-investor', label:'中国高净值与跨境证券投资人', detail:'股权转让 / 房产 / 港美股', group:'个人身份'},
  {id:'us-resident', label:'美国税务居民个人', detail:'US Citizen / 绿卡 / SPT 居民', group:'个人身份'},
  {id:'us-nra-f1', label:'美国非居民个人 / F-1 留学生', detail:'NRA / Form 1040-NR', group:'个人身份'},
  {id:'eu-individual', label:'欧洲个人', detail:'英 / 法 / 德 / 西税务居民或外派新移民', group:'个人身份'},
  {id:'cn-sole-prop', label:'中国个体工商户', detail:'查账 / 核定 / 定期定额', group:'企业与经营主体'},
  {id:'cn-partnership', label:'中国个人独资企业 / 合伙企业', detail:'经营所得穿透', group:'企业与经营主体'},
  {id:'cn-small-llc', label:'中国小规模纳税人有限公司', detail:'季 30 万门槛 / 1% / 小微 5%（须核实适用期和资格）', group:'企业与经营主体'},
  {id:'cn-general-llc', label:'中国一般纳税人有限公司', detail:'增值税 13% / 9% / 6% · 企税 25% 或优惠 5% / 15%', group:'企业与经营主体'},
  {id:'cn-tech-cbec', label:'中国高新科技 / 跨境电商与外贸企业', detail:'高新资质 / 出口退税 / 海关申报', group:'企业与经营主体'},
  {id:'us-smllc-foreign', label:'美国单人 LLC', detail:'含外资全资 Disregarded Entity', group:'企业与经营主体'},
  {id:'us-scorp', label:'美国 S-Corporation', detail:'Form 2553 穿透实体', group:'企业与经营主体'},
  {id:'us-ccorp', label:'美国 C-Corporation', detail:'Form 1120 独立纳税主体', group:'企业与经营主体'},
] as const

export const jurisdictions = [
  {id:'CN-MAINLAND', label:'中国内地一般地区'},
  {id:'CN-PARK', label:'税收洼地 / 核定征收园区'},
  {id:'CN-HAINAN', label:'海南自由贸易港'},
  {id:'CN-GBA', label:'粤港澳大湾区'},
  {id:'US-CA', label:'加州 CA'},
  {id:'US-NY', label:'纽约州 / 纽约市 NY / NYC'},
  {id:'US-TX', label:'德克萨斯州 TX'},
  {id:'US-FL', label:'佛罗里达州 FL'},
  {id:'US-WA', label:'华盛顿州 WA'},
  {id:'US-DE', label:'特拉华州 DE'},
  {id:'US-NV', label:'内华达州 NV'},
  {id:'EU-UK', label:'英国 UK'},
  {id:'EU-FR', label:'法国 FR'},
  {id:'EU-DE', label:'德国 DE'},
  {id:'EU-ES', label:'西班牙 ES'},
] as const

export type Identity = typeof identities[number]['id']
export type Jurisdiction = typeof jurisdictions[number]['id']
export type Region = 'CN' | 'US' | 'EU'
export const regionLabels = {CN:'中国内地', US:'美国联邦与 7 重点州', EU:'欧洲重点四国'}
const defaults: Record<Region, Jurisdiction> = {CN:'CN-MAINLAND', US:'US-CA', EU:'EU-UK'}
export const defaultDate = '2026-12-29'
export const severityOrder = ['critical','high','moderate','low'] as const
export type Severity = typeof severityOrder[number]
export const levels = {
  critical: {light:'红灯', label:'重大法律 / 涉刑红线'},
  high: {light:'橙灯', label:'补税与行政罚则高风险'},
  moderate: {light:'黄灯', label:'政策临界 / 申报提醒'},
  low: {light:'绿灯', label:'常规法定合规基线'},
}
export interface ComplianceInput {
  identity: Identity
  jurisdiction: Jurisdiction
  taxYear: number
  assessmentDate?: string
  scenarios?: readonly string[]
}
export type AssessmentScope = Required<ComplianceInput>
export interface Scenario { id: string; label: string }
export interface RiskFinding {
  id: string
  severity: Severity
  category: string
  title: string
  whyItApplies: string
  legalConsequence: string
  legalBasis: string
  sourceIds: string[]
  relatedEntryIds: string[]
  officialUrls?: string[]
  actionChecklist: string[]
}
export interface RiskRule extends RiskFinding {
  kind: 'baseline' | 'time' | 'scenario'
  region: Region | 'CN-US' | 'CN-EU' | 'EU-US'
  identities?: Identity[]
  jurisdictions?: Jurisdiction[]
  from?: string
  until?: string
  scenario?: Scenario
}
export interface ComplianceAssessment {
  input: AssessmentScope
  scopeLabel: string
  scenarioLabels: string[]
  overallLevel: Severity
  hasLegalRisk: boolean
  verdictHeadline: string
  verdictSummary: string
  counts: Record<Severity, number>
  timeWindowAlerts: RiskFinding[]
  findings: RiskFinding[]
  mandatoryDisclaimer: string
  version: string
}

// JSON import widens literal strings. The rule audit tests exercise the complete catalog.
export const riskRules: readonly RiskRule[] = registry.rules as RiskRule[]

export function regionOf(id: Identity | Jurisdiction): Region {
  return id.slice(0, 2).toUpperCase() as Region
}
export function defaultJurisdiction(identity: Identity) {
  return defaults[regionOf(identity)]
}

export function validDate(date: string | undefined): date is string {
  if (!date || !/^[1-9]\d{3}-\d\d-\d\d$/.test(date)) return false
  const stamp = Date.parse(date)
  return Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(date)
}
export function dateForYear(year: number, current = defaultDate) {
  const next = String(year) + current.slice(4)
  if (validDate(next)) return next
  // A leap day retains its month when switching to a common year.
  const feb28 = year + '-02-28'
  return validDate(feb28) ? feb28 : defaultDate
}

function applies(rule: RiskRule, input: AssessmentScope) {
  const {identity, jurisdiction, assessmentDate} = input
  const origin = regionOf(identity)
  const destination = regionOf(jurisdiction)
  const matchesRegion = rule.region.includes('-')
    ? rule.region === [origin, destination].sort().join('-')
    : rule.region === origin || rule.region === destination
  return matchesRegion &&
    (!rule.identities || rule.identities.includes(identity)) &&
    (!rule.jurisdictions || rule.jurisdictions.includes(jurisdiction)) &&
    (!rule.from || assessmentDate >= rule.from) && (!rule.until || assessmentDate <= rule.until)
}

export function availableScenarios(input: AssessmentScope): Scenario[] {
  const choices = new Map<string, Scenario>()
  for (const rule of riskRules) {
    if (rule.scenario && applies(rule, input)) choices.set(rule.scenario.id, rule.scenario)
  }
  return [...choices.values()]
}

export function normalizeInput(input: ComplianceInput): AssessmentScope {
  const assessmentDate = validDate(input.assessmentDate) ? input.assessmentDate : dateForYear(input.taxYear)
  const scope = {...input, assessmentDate, taxYear:Number(assessmentDate.slice(0,4)), scenarios:input.scenarios ?? []}
  // Inactive, unknown and duplicate choices never affect an evaluation or its report.
  const scenarios = availableScenarios(scope).filter(s => scope.scenarios.includes(s.id)).map(s => s.id)
  return {...scope, scenarios}
}

export function assessCompliance(input: ComplianceInput): ComplianceAssessment {
  const scope = normalizeInput(input)
  const identity = identities.find(i => i.id === scope.identity)!
  const jurisdiction = jurisdictions.find(j => j.id === scope.jurisdiction)!
  const scopeLabel = [identity.label, jurisdiction.label, scope.assessmentDate].join(' · ')
  const counts = {critical:0, high:0, moderate:0, low:0}
  const findings: RiskFinding[] = []
  const timeWindowAlerts: RiskFinding[] = []
  const scenarioLabels = new Set<string>()
  for (const rule of riskRules) {
    if (!applies(rule, scope)) continue
    if (rule.scenario) {
      if (!scope.scenarios.includes(rule.scenario.id)) continue
      scenarioLabels.add(rule.scenario.label)
    }
    const finding = {...rule, whyItApplies:scopeLabel + '。' + rule.whyItApplies}
    findings.push(finding)
    if (rule.kind === 'time') timeWindowAlerts.push(finding)
    counts[rule.severity]++
  }
  findings.sort((a,b) => severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity))
  const overallLevel = findings[0].severity
  const hasLegalRisk = counts.critical + counts.high > 0
  const verdictHeadline = hasLegalRisk ? '存在实质法律/税务风险'
    : counts.moderate ? '存在需关注临界/合规提醒' : '当前设定下以常规法定合规义务为主'
  const priority = hasLegalRisk ? '请优先复核「' + findings[0].title + '」并保存原始凭证。' :
    '请逐项核实适用条件与截止日。未触发高风险提示不代表已合规。'
  const verdictSummary = (scenarioLabels.size ? '已结合所选 ' + scenarioLabels.size + ' 项行为核对法定义务。'
    : '未选择行为，仅检查身份、所在地和时间对应的法定义务。') + priority + '评级不认定违法事实，实务须经专业人士独立判断。'
  return {
    input:scope, scopeLabel, scenarioLabels:[...scenarioLabels], overallLevel, hasLegalRisk,
    verdictHeadline, verdictSummary, counts, timeWindowAlerts, findings, mandatoryDisclaimer, version:registry.version,
  }
}
