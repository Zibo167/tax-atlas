import { useData } from './data'
import { draftLabel } from './engines/ruleResolver'
import { sourceById } from './policy'
import type { Region } from './studioModel'

export default function RuleControls({ region }: { region: Region }) {
  const { assumeExtension, setAssumeExtension, usYear, setUsYear } = useData()
  if (region === 'cn') return <div className="rule-controls">
    <label><input type="checkbox" checked={assumeExtension}
      onChange={e => setAssumeExtension(e.target.checked)}/> 假设延续（草稿模拟）</label>
    <span>仅模拟所得税优惠与同期六税两费减免延续，不改变法定期限、增值税分期或老板方案的年度核验要求。</span>
    {assumeExtension && <strong role="status">{draftLabel} · 本标签页内的结果、排名和报告均为模拟。</strong>}
  </div>
  return <div className="rule-controls">
    <label>美国税年 <select value={usYear} onChange={e => setUsYear(e.target.value === '2027' ? 2027 : 2026)}>
      <option value="2026">2026</option><option value="2027">2027</option>
    </select></label>
    {usYear === 2027 && <strong role="status">2027 州税参数待核实。州和地方税、含州税的合计与排名仅参考 2026 历史参数。
      <a className="underline" href={sourceById('us-irs-2027').url} target="_blank" rel="noreferrer">联邦税档 · Rev. Proc. 2026-35</a></strong>}
    <a className="underline" href={sourceById('us-wa-2028').url} target="_blank" rel="noreferrer">
      华州 9.9% 高收入税 2028 年起生效，本税年不计入</a>
  </div>
}
