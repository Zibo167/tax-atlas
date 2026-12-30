import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, Copy, Printer, X } from 'lucide-react'
import type { CnRules } from '../data'
import type { SmartDiagnosticInput } from '../engines/cnSmartDiagnosticEngine'
import {
  disclaimer, formatSmartReportMarkdown, planColumns, planRows, reportSources, reportTitle, reportVersion,
  scenarioSummary, type SmartReport,
} from './smartReport'
import { SmartSnapshots } from './SmartSnapshots'

type ReportProps = { input: SmartDiagnosticInput, r: SmartReport, rules: CnRules, draft: boolean }

export function ReportTools({ input, r, rules, draft, onRestore }: ReportProps & {
  onRestore: (value: SmartDiagnosticInput) => void
}) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle')
  useEffect(() => {
    if (copyState !== 'copied') return
    const timer = window.setTimeout(() => setCopyState('idle'), 2200)
    return () => window.clearTimeout(timer)
  }, [copyState])

  async function copy() {
    const markdown = formatSmartReportMarkdown(input, r, rules, draft)
    try {
      await navigator.clipboard.writeText(markdown)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }
  const copied = copyState === 'copied'
  return <div className="smart-tools">
    <p className="share-notice">打印和 Markdown 含测算金额与适用条件，分享前请核对范围。</p>
    <div className="report-actions">
      <button type="button" className="btn" onClick={() => window.print()}><Printer size={16}/>打印 / 导出 PDF 报告</button>
      <button type="button" className="btn" aria-live="polite" onClick={copy} data-copied={copied}>
        {copied ? <Check size={16}/> : <Copy size={16}/>}
        {copied ? '已复制' : '复制 Markdown 摘要'}
      </button>
    </div>
    <SmartSnapshots input={input} rules={rules} onRestore={onRestore}/>
    {copyState === 'manual' && <div className="manual-copy surface">
      <label htmlFor="report-copy">浏览器未允许写入剪贴板，请手动复制下方摘要。</label>
      <button type="button" className="icon-btn" aria-label="关闭手动复制" onClick={() => setCopyState('idle')}><X size={16}/></button>
      <textarea id="report-copy" autoFocus readOnly rows={6} onFocus={e => e.currentTarget.select()}
        value={formatSmartReportMarkdown(input, r, rules, draft)}/>
    </div>}
  </div>
}

const today = () => new Date().toLocaleDateString('zh-CN', { dateStyle: 'long' })

export function ReportHeader({ input, rules, draft }: Omit<ReportProps, 'r'>) {
  const [date, setDate] = useState(today)
  useEffect(() => {
    // A tab can stay open overnight. The browser snapshots the page in this event.
    const updateDate = () => flushSync(() => setDate(today()))
    window.addEventListener('beforeprint', updateDate)
    return () => window.removeEventListener('beforeprint', updateDate)
  }, [])
  return <header className="report-print report-header">
    <div><b>TaxAtlas · 寰宇财税库</b><span>生成日期　{date}　 /　规则版本　{reportVersion(rules, draft)}</span></div>
    <h1>{reportTitle}</h1>
    <p><strong>场景摘要（脱敏）</strong>　{scenarioSummary(input)}</p>
  </header>
}

export function ReportTable({ r }: { r: SmartReport }) {
  return <table className="report-print report-table" aria-label="四方案税负及现金流">
    <thead><tr>{planColumns.map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
    <tbody>{planRows(r).map(([name, ...values], index) => <tr key={name} data-best={r.plans[r.order[index]] === r.best}>
      <th scope="row">{name}</th>{values.map((value, i) => <td key={planColumns[i + 1]}>{value}</td>)}
    </tr>)}</tbody>
  </table>
}

export function ReportFooter({ r, rules }: Pick<ReportProps, 'r' | 'rules'>) {
  return <footer className="report-print report-footer">
    <p><strong>官方依据</strong>　{reportSources(r, rules).map(([name, url]) =>
      <a key={url} href={url} rel="noreferrer">{name}</a>)}</p>
    <p><strong>免责声明</strong>　{disclaimer}</p>
  </footer>
}
