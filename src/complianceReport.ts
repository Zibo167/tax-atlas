import { releaseLabel } from './releaseInfo'
import { officialById, sources } from './studioModel'
import { progressSummary, reviewLabels, levels, mandatoryDisclaimer, severityOrder, type ComplianceAssessment, type RiskFinding } from './engines/complianceEngine'

const bySource = new Map(sources.map(s => [s.id, s]))
export function findingReferences(finding: RiskFinding) {
  const portals = finding.sourceIds.map(id => {
    const source = bySource.get(id)!
    return {label:source.authority + ' · ' + source.title, url:source.url}
  })
  const direct = (finding.officialUrls ?? []).map((url, i) => ({
    label:'官方原文 ' + (i+1) + ' · ' + new URL(url).hostname, url,
  }))
  const articles = finding.relatedEntryIds.map(id => ({
    label:officialById.get(id)!.title.replaceAll('**',''), url:'/library?id=' + encodeURIComponent(id),
  }))
  return {official:[...portals,...direct], articles}
}

export function assessmentContext(report: ComplianceAssessment) {
  return report.scenarioLabels.length ? '所选行为 · ' + report.scenarioLabels.join('、') : '未选行为 · 仅检查法定义务'
}

function markdownLink(label: string, url: string) {
  return '[' + label.replaceAll('[','\\[').replaceAll(']','\\]') + '](<' + url + '>)'
}

export function buildComplianceMarkdown(report: ComplianceAssessment, siteOrigin = '') {
  // Never append caller-supplied paths, query strings or fragments to internal references.
  try {
    const url = new URL(siteOrigin)
    siteOrigin = ['http:','https:'].includes(url.protocol) ? url.origin : ''
  } catch { siteOrigin='' }
  const level = levels[report.overallLevel]
  const notice = '> ' + mandatoryDisclaimer
  const lines = [
    notice, '', '# TaxAtlas · 合规风险预判底稿', '',
    releaseLabel, '', report.scopeLabel + ' · 规则 v' + report.version, '', assessmentContext(report), '',
    '## ' + level.light + ' · ' + level.label + ' · ' + report.verdictHeadline, '',
    report.verdictSummary, '', report.coverage, '',
    '明确否 · '+(report.negativeLabels.join('、') || '无')+'。未回答 '+report.unanswered+' 项，未勾选不等于否。', '',
    progressSummary(report)+'。核查进度仅为本人记录，不抵销风险提示。', '',
    severityOrder.map(key => levels[key].light + ' ' + report.counts[key] + ' 项').join(' / '), '',
  ]
  if (report.timeWindowAlerts.length) {
    lines.push('## 时点提醒', '', ...report.timeWindowAlerts.map(item => '- ' + item.title), '')
  }
  for (const [idx,finding] of report.findings.entries()) {
    const {official,articles} = findingReferences(finding)
    lines.push(
      '## ' + (idx+1) + '. ' + levels[finding.severity].light + ' · ' + finding.title, '',
      finding.category + ' · 规则 `' + finding.id + '`', '',
      '**核查进度** '+reviewLabels[report.input.reviews[finding.id]??'unknown'], '',
      '**适用原因** ' + finding.whyItApplies, '',
      '**法律后果** ' + finding.legalConsequence, '',
      '**法律依据** ' + finding.legalBasis, '',
      '### 官方参考法律来源', '', ...official.map(ref => '- ' + markdownLink(ref.label, ref.url)), '',
      '### 站内深度法条词条', '', ...articles.map(ref => '- ' + markdownLink(ref.label, siteOrigin + ref.url)), '',
      '### 合规整改与留证清单', '', ...finding.actionChecklist.map(item => '- [ ] ' + item), '',
    )
  }
  return [...lines, '---', '', notice].join('\n')
}

export function printComplianceReport() {
  window.print()
}

export async function copyComplianceReport(report: ComplianceAssessment) {
  const markdown = buildComplianceMarkdown(report, window.location.origin)
  try {
    await navigator.clipboard.writeText(markdown)
    return ''
  } catch {
    return markdown
  }
}
