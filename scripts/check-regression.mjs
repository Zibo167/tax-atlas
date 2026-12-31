import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'

// Read amounts from the production UI. Keep currency and two decimals in the evidence.
export async function checkVat(page, metric, sales, actual) {
  const year = page.getByLabel('增值税所属年度')
  const mode = page.getByLabel('申报周期与测算范围')
  const period = page.getByLabel('所属期')
  const peak = page.getByRole('spinbutton', { name:/最高季度收入占比/ })
  const quarterRows = () => page.getByRole('region', { name:'分季增值税估算' }).locator('tbody tr')
    .evaluateAll(rows => rows.map(row => [...row.querySelectorAll('td')].slice(0,2).map(td => td.textContent)))
  const edit = async (field, value) => {
    await field.fill(value)
    await field.blur()
  }
  assert.equal(await year.inputValue(), '2026')
  assert.equal(await peak.inputValue(), '25')
  const toggle = await page.getByRole('checkbox', { name:/起征点|新法/ }).count()
  actual.T03 = { quarters:await quarterRows(), annual:await metric('经营主体代收增值税'), manualSwitches:toggle }
  assert.deepEqual(actual.T03, {
    quarters:Array(4).fill(['¥300,000.00','¥3,000.00']), annual:'¥12,000.00', manualSwitches:0,
  })
  await edit(sales,'600000')
  await edit(peak,'50')
  const quarters = await quarterRows()
  actual.T05 = { quarters, taxable:quarters.filter(row => row[1] !== '¥0.00').length, annual:await metric('经营主体代收增值税') }
  assert.deepEqual(actual.T05, {
    quarters:[['¥300,000.00','¥3,000.00'], ...Array(3).fill(['¥100,000.00','¥0.00'])], taxable:1, annual:'¥3,000.00',
  })
  await edit(peak,'25')
  await mode.selectOption('monthly')
  const tax = () => metric('当期代收增值税')
  await year.selectOption('2025')
  await period.selectOption('12')
  await edit(page.getByRole('spinbutton',{ name:/当月不含税销售额/ }),'100000')
  const december = await tax()
  await year.selectOption('2026')
  await period.selectOption('1')
  actual.T01 = { '2025-12':december, '2026-01':await tax() }
  assert.deepEqual(actual.T01, { '2025-12':'¥0.00', '2026-01':'¥1,000.00' })
  await mode.selectOption('quarterly')
  assert.equal(await period.inputValue(),'1')
  const amount = page.getByRole('spinbutton',{ name:/当季不含税销售额/ })
  await edit(amount,'299999')
  actual.T02 = await tax()
  assert.equal(actual.T02,'¥0.00')
  await edit(amount,'300001')
  actual.T04 = await tax()
  assert.equal(actual.T04,'¥3,000.01')
  await edit(amount,'350000')
  const type = page.getByLabel('交易类型')
  await type.selectOption('real_estate_rental')
  actual.T06 = { warning:await page.getByRole('alert').innerText(), vatRows:await page.getByText('当期代收增值税').count() }
  assert.match(actual.T06.warning,/出租不动产超出本工具范围/)
  assert.equal(actual.T06.vatRows,0)
  await type.selectOption('ordinary_taxable_goods')
  await mode.selectOption('annual')
}

export async function checkResidency(page, warning) {
  const inputs = await page.locator('.wizard-days input').evaluateAll(fields => fields.map(f => f.value))
  assert.deepEqual(inputs.slice(0,4),['190','120','150','90'])
  assert.equal(await page.getByLabel('中国有住所').isChecked(),false)
  assert.equal(await page.getByLabel('F-1 前 5 年豁免').isChecked(),false)
  const alert = await warning.innerText()
  assert.match(alert,/185 天/)
  assert.match(alert,/协定居民身份待复核/)
  assert.match(alert,/暂停个人/)
  assert.doesNotMatch(alert,/\d+%|提交.*W-8BEN|W-9/)
  const notices = [
    await page.locator('.wizard-rates').evaluate(el=>el.parentElement.previousElementSibling.textContent),
    await page.locator('.wizard-checks').evaluate(el=>el.previousElementSibling.textContent),
  ]
  assert.deepEqual(notices, Array(2).fill('独立查表示例，未带入上方身份'))
  return { inputs:inputs.slice(0,4), alert, notices }
}

export async function checkPeriods(page) {
  const { entries } = JSON.parse(await readFile('data/knowledge/cn-tax.json','utf8'))
  const { effectiveTo, status } = entries.find(e => e.id === 'cn-iit-bonus-equity')
  assert.equal(effectiveTo,null)
  assert.equal(status,'部分政策将到期')
  const rows = page.locator('.entry .policy-list > div')
  const validity = async title => rows.filter({hasText:title}).locator('span').innerText()
  const bonus = await validity('年终奖单独计税')
  const equity = await validity('上市公司股权激励单独计税')
  const pension = await validity('2024年第21号')
  assert.match(bonus,/2027-12-31$/)
  assert.match(equity,/2027-12-31$/)
  assert.match(pension,/原文未列截止日/)
  return { effectiveTo, status, bonus, equity, pension }
}

export async function checkGains(page) {
  assert.equal(await page.getByLabel('联邦申报身份').inputValue(),'single')
  for (const [name,value] of [[/工资等普通收入/,'60000'],[/短期净利得/,'0'],[/长期净利得/,'10000']]) {
    const field = page.getByRole('spinbutton',{ name })
    await field.fill(value)
    await field.blur()
  }
  const text = await page.locator('main').textContent()
  const metric = label => page.locator('dt').filter({hasText:label}).locator('..').locator('dd').first().innerText()
  const result = {
    standard:text.match(/标准扣除 (\$[\d,.]+)/)?.[1],
    ordinary:await metric('普通应税所得'),
    bands:text.match(/0% 档计入 (\$[\d,.]+)，15% 档计入 (\$[\d,.]+)/)?.slice(1),
    federal:await metric('长期利得与合格股息税'),
  }
  assert.deepEqual(result, { standard:'$16,100.00', ordinary:'$43,900.00', bands:['$5,550.00','$4,450.00'], federal:'$667.50' })
  return result
}

// Offline consistency check only. Access dates and legal review are separate, human-maintained evidence.
export async function checkSources(page) {
  const { sources, annualSources } = JSON.parse(await readFile('data/sources.json','utf8'))
  const index = new Map(sources.map(s=>[s.id,s]))
  assert.equal(index.size,94)
  assert.equal(sources.length,94)
  const refs = []
  for (const path of await readdir('data',{recursive:true})) {
    if (!path.endsWith('.json')) continue
    JSON.parse(await readFile('data/'+path,'utf8'),(key,value)=>{
      if (key==='sourceId' || key==='sourceIds') {
        for (const id of key==='sourceId'?[value]:value) {
          const annual = path.replaceAll('\\','/')==='rules/us-2027.json' && annualSources.some(s=>s.id===id && s.contentReviewedAt && s.linkStatus==='opened')
          assert(index.has(id) || annual,path+' → '+id)
          refs.push(id)
        }
      }
      return value
    })
  }
  const labels = { direct:'原文直链', topic:'专题入口', search:'检索入口', pending:'待复核' }
  const cards = page.locator('.ps-list article')
  await cards.last().waitFor()
  const records = await cards.evaluateAll(items=>items.map(el=>({
    id:el.querySelector('code').textContent, url:el.querySelector('h3 a').getAttribute('href'),
    label:el.querySelector('strong').textContent, docNumber:el.querySelector('div:nth-child(2)>code').textContent,
    text:el.textContent,
  })))
  assert.equal(records.length,94)
  assert.equal(new Set(records.map(r=>r.id)).size,94)
  for (const r of records) {
    const s = index.get(r.id)
    assert.equal(r.label,s.jurisdiction+' · '+labels[s.linkType])
    assert.equal(r.url,s.url)
    assert.equal(r.docNumber,s.docNumber)
    for (const field of [s.authority,s.title,s.clause,s.effectiveFrom,s.effectiveTo,'链接 '+s.linkCheckedAt,
      '内容复核 '+(s.contentReviewedAt || '待复核')].filter(Boolean)) assert(r.text.includes(field),r.id+' '+field)
    if (s.linkType==='direct') {
      assert(s.clause && s.contentReviewedAt && s.linkStatus==='opened',r.id)
      assert(!/^\/(?:index\.html)?$/.test(new URL(s.url).pathname))
    }
    if (['search','pending'].includes(s.linkType)) assert.equal(s.contentReviewedAt,null)
    assert.equal(s.linkType==='pending',s.linkStatus==='unconfirmed')
  }
  const counts = Object.fromEntries(Object.keys(labels).map(k=>[k,sources.filter(s=>s.linkType===k).length]))
  assert.deepEqual(counts,{ direct:50, topic:22, search:17, pending:5 })
  return { counts, reviewed:sources.filter(s=>s.contentReviewedAt).length, dataRefs:refs.length,
    distinctDataRefs:new Set(refs).size, verifiedCards:records.map(r=>r.id) }
}
