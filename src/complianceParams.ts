import {
  defaultJurisdiction, identities, jurisdictions, normalizeInput, validDate,
  type AssessmentScope, type ComplianceInput,
} from './engines/complianceEngine'

export const presets: {label:string; input:ComplianceInput}[] = [
  {label:'园区公司私卡收款', input:{identity:'cn-small-llc', jurisdiction:'CN-PARK', taxYear:2026,
    scenarios:['cn-private-card','cn-shell','cn-shareholder-loan']}},
  {label:'外资 LLC 漏报 5472', input:{identity:'us-smllc-foreign', jurisdiction:'US-DE', taxYear:2026,
    scenarios:['us-5472','us-shell']}},
  {label:'纽约 F-1 炒股', input:{identity:'us-nra-f1', jurisdiction:'US-NY', taxYear:2026,
    scenarios:['us-f1-183','us-8843']}},
  {label:'西班牙新居民境外资产', input:{identity:'eu-individual', jurisdiction:'EU-ES', taxYear:2026,
    scenarios:['eu-es-assets','eu-es-wealth','eu-es-beckham']}},
]

export function readComplianceParams(search: string, hash: string) {
  // Accept normal SPA query links. Locally edited choices use the fragment so a
  // reload cannot send them to the host or put them in an HTTP referrer.
  const params = new URLSearchParams(hash.startsWith('#?') ? hash.slice(1) : search)
  const identity = identities.find(i => i.id === params.get('identity'))?.id ?? 'cn-employee'
  const jurisdiction = jurisdictions.find(j => j.id === params.get('jurisdiction'))?.id ?? defaultJurisdiction(identity)
  const date = params.get('date') ?? params.get('assessmentDate') ?? ''
  const year = params.get('year') ?? params.get('taxYear') ?? ''
  return normalizeInput({
    identity, jurisdiction, taxYear:/^[1-9]\d{3}$/.test(year) ? Number(year) : 2026,
    assessmentDate:validDate(date) ? date : undefined,
    scenarios:params.getAll('scenarios').flatMap(value => value.split(',')),
  })
}

export function complianceHash(input: AssessmentScope) {
  const params = new URLSearchParams({
    identity:input.identity, jurisdiction:input.jurisdiction, year:String(input.taxYear), date:input.assessmentDate,
  })
  if (input.scenarios.length) params.set('scenarios',input.scenarios.join(','))
  return '#?' + params
}
