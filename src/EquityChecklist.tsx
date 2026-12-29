import { useState } from 'react'

// Average employment may be fractional. Compare exact decimals, never a rounded percentage.
function checkHeadcount(average: string, cumulative: string) {
  if (!/^\d+(\.\d+)?$/.test(average) || !/^\d+$/.test(cumulative) ||
      average.length > 32 || !Number.isSafeInteger(Number(cumulative)) ||
      Number(average) <= 0 || Number(average) > Number.MAX_SAFE_INTEGER || Number(cumulative) <= 0) return null
  const [whole, fraction = ''] = average.split('.')
  const scale = 10n ** BigInt(fraction.length)
  return BigInt(cumulative) * 10n * scale <= BigInt(whole + fraction) * 3n
}

const checks = [
  ['主体与标的', '境内非上市居民企业向本公司员工授予本公司股权。股权奖励另可采用以技术成果投资入股其他境内居民企业取得的股权。'],
  ['审议批准', '计划经董事会、股东（大）会审议通过。未设股东（大）会的国有单位经上级主管部门审核批准。计划列明对象、标的、价格确定方法、条件、程序与期限等。'],
  ['激励对象', '由董事会或股东（大）会决定的技术骨干和高级管理人员。'],
  ['股票或股权期权', '自授予日起持有满 3 年，且自行权日起持有满 1 年。授予至行权不超过 10 年。'],
  ['限制性股票', '自授予日起持有满 3 年，且解禁后持有满 1 年。'],
  ['股权奖励', '自获得奖励日起持有满 3 年。各类激励的持有期限均须在计划中列明。'],
  ['奖励行业限制', '仅股权奖励需核对实施公司和标的公司均不属于限制性行业目录，分别按上一纳税年度主营业务收入占比最高的行业判断。'],
  ['递延备案', '个人选择递延后，公司应在期权行权、限制性股票解禁或取得奖励的次月 15 日内向主管税务机关报送备案表、计划、决议及任职等证明。奖励另附两家公司上年度主营业务收入构成说明。'],
]

export function EquityChecklist() {
  const [average, setAverage] = useState('')
  const [people, setPeople] = useState('')
  const passed = checkHeadcount(average, people)
  return <div className="equity-check">
    <p>累计激励人数不得超过最近 6 个月在职职工平均人数的 30%。从行权、解禁或获得奖励的上月起往前取 6 个月，按工资薪金全员全额扣缴明细申报人数求平均。</p>
    <div className="equity-fields">
      <label>最近 6 个月平均在职人数
        <input type="text" inputMode="decimal" placeholder="例如 100" value={average}
          onChange={e => setAverage(e.target.value)} aria-describedby="people-result"/>
      </label>
      <label>累计激励人数
        <input type="text" inputMode="numeric" placeholder="例如 30" value={people}
          onChange={e => setPeople(e.target.value)} aria-describedby="people-result"/>
      </label>
    </div>
    <p role="status" id="people-result" data-pass={passed}>
      {passed === null ? '暂不能判断。请填写大于 0 的平均人数和正整数累计人数。'
        : passed ? '人数条件通过，仍需核对其他条件。' : '人数条件不通过，累计激励人数超过平均在职人数的 30%。'}
    </p>
    <p className="small">按实际激励类型逐项勾选已核事项。勾选仅供本页记录，不自动认定递延资格。</p>
    {checks.map(([name, text]) => <label key={name} className="equity-item">
      <input type="checkbox"/><span><strong>{name}</strong>　{text}</span>
    </label>)}
    <p className="small"><a className="underline" href="https://fgk.chinatax.gov.cn/zcfgk/c102416/c5203666/content.html" target="_blank" rel="noreferrer">财税〔2016〕101号第一条</a> ·
      <a className="underline" href="https://fgk.chinatax.gov.cn/zcfgk/c100012/c5194681/content.html" target="_blank" rel="noreferrer">国家税务总局公告2016年第62号第一条第（一）、（二）、（五）项</a></p>
  </div>
}
