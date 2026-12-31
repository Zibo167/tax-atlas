import { describe, expect, it } from 'vitest'
import { officialById, sources } from '../../studioModel'
import { buildComplianceMarkdown } from '../../complianceReport'
import { complianceHash, presets, readComplianceParams } from '../../complianceParams'
import {
  assessCompliance, availableScenarios, dateForYear, defaultDate, identities, jurisdictions,
  mandatoryDisclaimer, normalizeInput, regionOf, riskRules, severityOrder, validDate,
  type Identity, type Jurisdiction, type RiskFinding,
} from '../complianceEngine'

// Historical rule fixtures remain in their original tax year even when the local clock advances.
const fixtureDay='2026-12-31'
function scan(identity:Identity, jurisdiction:Jurisdiction, assessmentDate = fixtureDay, ...scenarios:string[]) {
  return assessCompliance({identity,jurisdiction,taxYear:2026,assessmentDate,scenarios})
}
function content(findings:RiskFinding[]) {
  return findings.map(f=>[f.title, f.whyItApplies, f.legalBasis, f.legalConsequence, ...f.actionChecklist].join(' ')).join('\n')
}
const ids = (items:RiskFinding[]) => items.map(f=>f.id)

describe('compliance rule registry',()=>{
  it('has unique rules, valid references, date bounds, statutory grounds and professional checklists',()=>{
    expect(new Set(riskRules.map(r=>r.id)).size).toBe(riskRules.length)
    const labels = new Map<string,string>()
    for (const r of riskRules) {
      expect(r.id).toMatch(/^[a-z0-9-]+$/)
      expect(['baseline','time','scenario']).toContain(r.kind)
      expect(severityOrder).toContain(r.severity)
      expect(!!r.scenario).toBe(r.kind === 'scenario')
      if (r.scenario) {
        expect(labels.get(r.scenario.id) ?? r.scenario.label).toBe(r.scenario.label)
        labels.set(r.scenario.id,r.scenario.label)
      }
      for (const id of r.identities ?? []) expect(identities.some(i=>i.id===id),id).toBe(true)
      for (const id of r.jurisdictions ?? []) expect(jurisdictions.some(j=>j.id===id),id).toBe(true)
      for (const date of [r.from,r.until]) if (date) expect(validDate(date),r.id).toBe(true)
      if (r.from && r.until) expect(r.from<=r.until).toBe(true)
      for (const field of [r.category,r.title,r.whyItApplies,r.legalBasis,r.legalConsequence]) expect(field.trim(),r.id).toBeTruthy()
      expect(r.sourceIds.length,r.id).toBeGreaterThan(0)
      expect(r.relatedEntryIds.length,r.id).toBeGreaterThan(0)
      for (const id of r.sourceIds) expect(sources.find(s=>s.id===id)?.url,r.id + ' ' + id).toMatch(/^https:\/\//)
      for (const id of r.relatedEntryIds) expect(officialById.has(id),r.id + ' ' + id).toBe(true)
      for (const url of r.officialUrls ?? []) expect(new URL(url).protocol).toBe('https:')
      expect(r.actionChecklist.length,r.id).toBeGreaterThanOrEqual(2)
      expect(r.actionChecklist.join(''),r.id).toMatch(/税务师|会计师|CPA|律师|EA|CTA/)
    }
    expect(labels.size).toBeGreaterThanOrEqual(53)
  })

  it('covers all 210 combinations without scenarios and adds exactly one treaty check only across regions',()=>{
    expect(identities).toHaveLength(14)
    expect(jurisdictions).toHaveLength(15)
    for (const {id:identity} of identities) for (const {id:jurisdiction} of jurisdictions) {
      const report = scan(identity,jurisdiction)
      const matched = riskRules.filter(r=>ids(report.findings).includes(r.id))
      expect(matched.some(r=>r.kind==='baseline' && r.identities?.includes(identity))).toBe(true)
      expect(matched.some(r=>r.kind==='baseline' && r.jurisdictions?.includes(jurisdiction))).toBe(true)
      expect(matched.some(r=>r.scenario)).toBe(false)
      expect(matched.filter(r=>r.id.startsWith('cross-'))).toHaveLength(regionOf(identity)===regionOf(jurisdiction)?0:1)
      expect(report.hasLegalRisk).toBe(false)
      expect(report.mandatoryDisclaimer).toBe(mandatoryDisclaimer)
      expect(report.findings.every(f=>f.whyItApplies.startsWith(report.scopeLabel))).toBe(true)
    }
  })

  it('can activate every rule and never overlaps two versions of the same scenario',()=>{
    const reached = new Set<string>()
    for (const {id:identity} of identities) for (const {id:jurisdiction} of jurisdictions) {
      for (const assessmentDate of ['2025-09-30','2026-06-30',defaultDate,'2027-04-06','2028-01-01']) {
        const input = normalizeInput({identity,jurisdiction,assessmentDate,taxYear:2026})
        const choices = availableScenarios(input)
        const report = assessCompliance({...input,scenarios:choices.map(s=>s.id)})
        expect(report.scenarioLabels).toHaveLength(choices.length)
        const baselines = assessCompliance(input).findings.length
        expect(report.findings.length).toBe(baselines+choices.length)
        for (const f of report.findings) reached.add(f.id)
      }
    }
    expect(riskRules.filter(r=>!reached.has(r.id))).toEqual([])
  })

  it('uses exact valid dates, preserves leap months and rejects malformed deep links',()=>{
    expect(dateForYear(2026,'2024-02-29')).toBe('2026-02-28')
    expect(readComplianceParams('?identity=us-ccorp&year=2025&date=2025-02-29','')).toMatchObject({
      identity:'us-ccorp',jurisdiction:'US-CA',assessmentDate:dateForYear(2025),
    })
    expect(readComplianceParams('?identity=bad&jurisdiction=bad&year=-1&scenarios=us-5472','')).toMatchObject({
      identity:'cn-employee',jurisdiction:'CN-MAINLAND',assessmentDate:defaultDate,scenarios:[],
    })
    expect(readComplianceParams('?year=2028&date=2024-02-29','').taxYear).toBe(2024)
    expect(presets).toHaveLength(4)
    for (const {input} of presets) {
      const scope = normalizeInput(input)
      expect(scope.scenarios.length).toBe(input.scenarios!.length)
      expect(readComplianceParams('',complianceHash(scope))).toEqual(scope)
      expect(assessCompliance(input).hasLegalRisk).toBe(true)
    }
  })
})

describe('inclusive statutory boundaries',()=>{
  it('switches CN VAT, historical recovery periods, exact quarterly threshold and NEV relief at midnight',()=>{
    const before = scan('cn-small-llc','CN-MAINLAND','2025-12-31','cn-vat-30')
    const after = scan('cn-small-llc','CN-MAINLAND','2026-01-01','cn-vat-30')
    expect(ids(before.timeWindowAlerts)).toEqual(['cn-historical-vat','cn-nev-exempt'])
    expect(content(before.findings)).toMatch(/暂行条例.*3年.*5年.*0\.05%.*无期限/)
    expect(ids(before.findings)).toContain('cn-vat-30-old')
    expect(ids(after.timeWindowAlerts)).toEqual(['cn-vat-law','cn-nev-half'])
    expect(content(after.findings)).toMatch(/3类视同销售.*非经营活动/)
    expect(content(after.findings)).toContain('15,000元')
    expect(content(after.findings)).toContain('达到则全额计税')
  })
  it('alerts throughout 2027 and requires verification of unextended policies from 2028',()=>{
    for (const date of ['2027-01-01','2027-12-31']) {
      const r = scan('cn-employee','CN-HAINAN',date)
      expect(r.overallLevel).toBe('moderate')
      const cliff = content(r.timeWindowAlerts.filter(f=>f.id==='cn-sunset-2027'))
      for (const s of ['年终奖','200万元','5%','30万元','1%','六税两费','15%','新能源车']) expect(cliff).toContain(s)
    }
    const r = scan('cn-employee','CN-MAINLAND','2028-01-01')
    expect(r.overallLevel).toBe('high')
    expect(ids(r.timeWindowAlerts)).toEqual(['cn-vat-law','cn-sunset-2028'])
    expect(content(r.timeWindowAlerts)).toContain('财政部、国家税务总局最新续期')
  })
  it('switches Florida commercial rent by rental period and WA exclusion and rate by date of death',()=>{
    expect(ids(scan('us-ccorp','US-FL','2025-09-30').timeWindowAlerts)).toEqual(['us-fl-rent-before'])
    const fl = scan('us-ccorp','US-FL','2025-10-01')
    expect(ids(fl.timeWindowAlerts)).toEqual(['us-fl-rent-repeal'])
    expect(content(fl.timeWindowAlerts)).toContain('HB 7031')
    const before = content(scan('us-resident','US-WA','2026-06-30').timeWindowAlerts)
    const after = content(scan('us-resident','US-WA','2026-07-01').timeWindowAlerts)
    for (const s of ['5813','$3,076,000','35%']) expect(before).toContain(s)
    for (const s of ['6347','$3,000,000','20%']) expect(after).toContain(s)
    expect(before).not.toContain('6347')
    expect(after).not.toContain('35%')
  })
  it('limits CA SDI, TX PIR and NV MBT to the correct year windows',()=>{
    const ca = content(scan('us-resident','US-CA').timeWindowAlerts)
    for (const s of ['1.3%','13.3%','14.6%','无工资上限']) expect(ca).toContain(s)
    for (const date of ['2026-01-01','2027-12-31']) {
      expect(content(scan('us-ccorp','US-TX',date).timeWindowAlerts)).toMatch(/2,650,000.*5 月 15 日.*PIR/)
    }
    expect(scan('us-ccorp','US-TX','2028-01-01').timeWindowAlerts).toHaveLength(0)
    const nv = content(scan('us-ccorp','US-NV').timeWindowAlerts)
    for (const s of ['$4,000,000','$50,000','1.17%','1.554%']) expect(nv).toContain(s)
  })
  it('uses UK April tax years for dividends, FIG, LTR and the proposed BADR limit',()=>{
    const uk = (date:string) => scan('eu-individual','EU-UK',date,'eu-uk-badr')
    expect(content(uk('2026-04-05').timeWindowAlerts)).toContain('8.75%')
    expect(content(uk('2026-04-06').timeWindowAlerts)).toContain('10.75% / 35.75% / 39.35%')
    const before = uk('2027-04-05')
    const after = uk('2027-04-06')
    expect(content(before.timeWindowAlerts)).toContain('£1,000,000')
    expect(content(before.timeWindowAlerts)).toMatch(/FIG.*长期居民/)
    expect(ids(before.findings)).toContain('eu-uk-badr')
    expect(ids(after.findings)).toContain('eu-uk-badr-cut')
    expect(content(after.timeWindowAlerts)).toMatch(/£500,000.*最终立法/)
  })
  it('distinguishes French PFU, German allowance and Spanish savings brackets',()=>{
    expect(content(scan('eu-individual','EU-FR','2025-12-31').findings)).not.toContain('31.4%')
    const fr = content(scan('eu-individual','EU-FR').timeWindowAlerts)
    for (const s of ['31.4%','12.8%','18.6%']) expect(fr).toContain(s)
    const de = content(scan('eu-individual','EU-DE').findings)
    for (const s of ['€12,348','26.375%','Vorabpauschale']) expect(de).toContain(s)
    expect(content(scan('eu-individual','EU-ES').timeWindowAlerts)).toMatch(/€300,000.*30%/)
  })
})

const cases: [Identity,Jurisdiction,string,RegExp][] = [
  ['cn-small-llc','CN-PARK','cn-private-card',/50%至5倍/],
  ['cn-employee','CN-MAINLAND','cn-salary-split',/工资薪金/],
  ['cn-general-llc','CN-MAINLAND','cn-shareholder-loan',/20%/],
  ['cn-general-llc','CN-MAINLAND','cn-fake-invoice',/205条/],
  ['cn-investor','US-CA','cn-overseas-stocks',/2020年第3号/],
  ['cn-tech-cbec','CN-GBA','cn-foreign-payment',/7日/],
  ['cn-tech-cbec','CN-HAINAN','cn-export',/骗取出口退税/],
  ['cn-sole-prop','CN-PARK','cn-shell',/空壳/],
  ['us-smllc-foreign','US-DE','us-5472',/\$25,000/],
  ['us-scorp','US-CA','us-salary',/合理薪资/],
  ['us-scorp','US-CA','us-tfrp',/6672.*100%/],
  ['us-smllc-foreign','US-NV','us-shell',/特许税/],
  ['us-ccorp','US-DE','us-de-shares',/85,165/],
  ['us-ccorp','US-CA','us-ca-sdi',/1\.3%/],
  ['us-ccorp','US-NV','us-nv-mbt',/Commerce Tax/],
  ['us-ccorp','US-TX','us-tx-pir',/PIR/],
  ['us-resident','US-FL','us-fl-stamp',/Doc Stamp Tax/],
  ['us-resident','US-NY','us-ny-estate',/105%.*7,350,000/],
  ['us-resident','US-WA','us-wa-estate',/华州遗产/],
  ['us-nra-f1','US-NY','us-f1-183',/183 天.*30%/],
  ['us-nra-f1','US-TX','us-nra-estate',/60,000.*40%/],
  ['us-resident','US-FL','us-fbar',/10,000/],
  ['us-resident','US-DE','us-3520',/100,000.*25%/],
  ['us-resident','US-DE','us-pfic',/8621/],
  ['eu-individual','EU-UK','eu-uk-fig',/第 5 个税年/],
  ['eu-individual','EU-UK','eu-uk-iht',/10 年/],
  ['eu-individual','EU-FR','eu-fr-3916',/€1,500.*€10,000/],
  ['eu-individual','EU-DE','eu-de-exit',/§6 AStG.*1%/],
  ['eu-individual','EU-DE','eu-de-broker',/Anlage KAP/],
  ['eu-individual','EU-ES','eu-es-assets',/Modelo 720.*721.*3 月 31 日/],
  ['eu-individual','EU-ES','eu-es-wealth',/ITSGF/],
  ['eu-individual','EU-ES','eu-es-beckham',/6 个月.*24%/],
]
it.each(cases)('%s in %s flags %s with concrete consequences',(identity,jurisdiction,scenario,pattern)=>{
  const result = scan(identity,jurisdiction,fixtureDay,scenario)
  expect(result.hasLegalRisk).toBe(true)
  expect(['critical','high']).toContain(result.overallLevel)
  expect(result.findings[0].id).toBe(scenario)
  expect(content([result.findings[0]])).toMatch(pattern)
})

it('sorts, counts and de-duplicates findings deterministically and locks both Markdown notices',()=>{
  const input = {identity:'cn-small-llc',jurisdiction:'CN-PARK',taxYear:2026,
    scenarios:['cn-vat-30','cn-shareholder-loan','cn-fake-invoice','cn-fake-invoice','us-5472']} as const
  const result = assessCompliance(input)
  expect(result).toEqual(assessCompliance({...input, scenarios:[...input.scenarios].reverse()}))
  expect(result.counts).toEqual({critical:1,high:1,moderate:1,low:4})
  expect(result.overallLevel).toBe('critical')
  expect(result.findings.slice(0,4).map(f=>f.severity)).toEqual(severityOrder)
  expect(result.mandatoryDisclaimer).toContain('绝不能直接利用本数据库的判断作为准绳')
  expect(result.mandatoryDisclaimer).toContain('必须经过执业税务师')
  const md = buildComplianceMarkdown(result)
  expect(md.startsWith('> ' + mandatoryDisclaimer)).toBe(true)
  expect(md.endsWith('> ' + mandatoryDisclaimer)).toBe(true)
  for (const f of result.findings) {
    for (const text of [f.id, f.legalConsequence, f.legalBasis, ...f.actionChecklist]) expect(md).toContain(text)
  }
  expect(md).toContain('/library?id=')
})
