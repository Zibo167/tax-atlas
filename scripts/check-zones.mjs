import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function checkTreaties({page,layout,shot,scope}) {
  const filters = page.locator('.dta-filters')
  const status = page.locator('.list-head [role=status]')
  const rows = page.locator('table.dta tbody tr')
  const counts = []
  async function expectRows(n) {
    await status.filter({hasText:new RegExp('^'+n+' / 13 ')}).waitFor()
    const count = await rows.count()
    assert.equal(count,n)
    counts.push(count)
  }
  await layout('.dta-filters')
  await expectRows(13)
  await filters.getByLabel('国家或地区').selectOption({label:'荷兰'})
  await expectRows(2)
  assert.match(await rows.last().innerText(),/美国 → 荷兰/)
  await filters.getByLabel('国家或地区').selectOption({label:'英国'})
  await expectRows(2)
  await filters.getByLabel('协定类别').selectOption({label:'美欧协定'})
  await expectRows(1)
  const keyword = filters.getByLabel('协定关键词')
  await keyword.fill('us-uk')
  await expectRows(1)
  assert.match(await rows.innerText(),/美国 ↔ 英国/)
  await filters.scrollIntoViewIfNeeded()
  await shot(scope+'-dta-dark')
  await page.getByRole('button',{name:'切换浅色模式'}).first().click()
  await page.locator('html[data-theme=light]').waitFor()
  assert.equal(await keyword.inputValue(),'us-uk')
  await keyword.fill('TaxAtlas无结果样本Q73')
  await expectRows(0)
  await layout('.dta-empty')
  await page.locator('.dta-empty').scrollIntoViewIfNeeded()
  await page.evaluate(()=>Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished)))
  await shot(scope+'-dta-empty')
  await filters.getByRole('button',{name:'清除筛选'}).click()
  await expectRows(13)
  await page.getByRole('button',{name:'切换深色模式'}).first().click()
  await filters.getByRole('link',{name:'双边协定预提税速查'}).click()
  await page.locator('#treaty-title:focus').waitFor()
  assert.equal(new URL(page.url()).searchParams.get('scope'),scope)
  return counts
}

export async function checkZones({page,go,layout,shot}) {
  const bookmarks = 'taxatlas:bookmarks:v1'
  const saved = ['cn-acc-payroll-sharebased','cn-iit-comprehensive','cn-iit-bonus-equity']
  await page.evaluate(([k,ids])=>localStorage.setItem(k,JSON.stringify(ids)),[bookmarks,saved])
  const mark = page.locator('.entry .bookmark-button')
  for (const id of saved) {
    await go('/library?entry='+id)
    assert.equal(await mark.getAttribute('aria-pressed'),'true')
  }
  const records = {}
  for (const scope of ['personal','business']) {
    await go('/')
    await page.locator('.entrances h2 a[href*="/'+scope+'"]').click()
    await layout('.topic-grid')
    assert.equal(await page.locator('.topic').count(),scope==='personal'?8:11)
    await shot(scope)
    await page.locator('.dual-topics a[href*="cn-iit-bonus-equity"]').click()
    const active = scope==='personal'
    assert.equal(await mark.getAttribute('aria-pressed'),String(active))
    await mark.click()
    await page.reload()
    await page.locator('.entry .bookmark-button[aria-pressed='+!active+']').waitFor()
    const source = page.locator('[data-source=cn-2016-101]')
    const link = source.locator('.source-link')
    const article = await link.textContent()
    const url = await link.getAttribute('href')
    assert.match(article,/财税〔2016〕101号/)
    assert.match(url,/c5203666/)
    await source.locator('.source-record').click()
    const card = page.locator('.ps-list article')
    assert.equal(await card.locator('h3 a').getAttribute('href'),url)
    assert.equal(await card.locator('code').first().textContent(),'cn-2016-101')
    await shot(scope+'-source')
    const studio = await card.textContent()
    await go('/'+scope)
    await page.locator('.zone-top a[href*="/compare"]').click()
    const tabs = page.locator('.compare-tabs a')
    await tabs.first().waitFor()
    assert.equal(await tabs.count(),5)
    assert.match(await tabs.first().getAttribute('href'),scope==='personal'?/jurisdiction/:/accounting/)
    await page.locator('.compare-tabs a[href*="tab=dta"]').click()
    await layout('.table-shell:has(table.dta)')
    const counts = await checkTreaties({page,layout,shot,scope})
    await page.locator('.compare-tabs a[href*="tab=wizard"]').click()
    await page.getByText(/不得直接作为企业税务居民/).waitFor()
    const rates = page.locator('.wizard-rates')
    const before = await rates.innerText()
    await rates.scrollIntoViewIfNeeded()
    await shot(scope+'-US-CN')
    await page.getByLabel('收款方居民国').selectOption('UK')
    const after = await rates.innerText()
    assert.notEqual(before,after)
    await shot(scope+'-US-UK')
    records[scope] = { article, url, studio, before, after, counts }
  }
  assert.deepEqual(records.personal,records.business)
  const restored = await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),bookmarks)
  assert.deepEqual(restored.toSorted(),saved.toSorted())
  await go('/business')
  await page.locator('.task-links a[href*="#rates"]').click()
  const selector = '#rates .table-shell'
  await layout(selector)
  const table = page.locator(selector)
  await table.focus()
  await page.keyboard.press('ArrowRight')
  await table.evaluate(el=>el.scrollLeft=el.scrollWidth)
  assert(await table.evaluate(el=>el.scrollWidth-el.clientWidth-el.scrollLeft<=1))
  await shot('vat-table')
  await go('/business')
  await page.locator('.task-links a[href*="/compliance"]').click()
  const identity = page.getByLabel('经营 / 纳税身份')
  const businessDefault = await identity.inputValue()
  assert.equal(businessDefault,'cn-sole-prop')
  await identity.selectOption('cn-employee')
  assert.equal(new URL(page.url()).hash,'')
  assert.equal(new URL(page.url()).search,'?scope=business')
  await page.reload()
  assert.equal(await identity.inputValue(),'cn-employee')
  await identity.selectOption('cn-general-llc')
  assert.equal(await identity.locator('option').count(),14)
  await page.getByRole('button',{name:'清空自查草稿'}).click()
  await go('/compliance?scope=personal')
  const personalDefault = await identity.inputValue()
  assert.equal(personalDefault,'cn-employee')
  await go('/compliance?scope=personal&identity=cn-general-llc')
  assert.equal(await identity.inputValue(),'cn-general-llc')
  await go('/compliance?scope=business&identity=cn-employee')
  assert.equal(await identity.inputValue(),'cn-employee')
  console.log(page.viewportSize().width,'DEF-V3-03',businessDefault,personalDefault,'DEF-V3-04',records.personal.counts)
  return { shared:records.personal, restored, businessDefault, personalDefault }
}

// Between changing the original diagnostic and restoring its snapshot, use the same tab
// for a fresh four-plan report. The copy fallback is intentional (clipboard permission denied).
export async function checkOwner({page,go,button,shot,layout,output}) {
  const snapshots = 'taxatlas:smart-snapshots:v1'
  const original = await page.evaluate(k=>sessionStorage.getItem(k),snapshots)
  assert(original)
  const table = page.locator('.owner-table')
  const wage = page.locator('#owner-wageB')
  const dividend = page.locator('#owner-dividendC')
  let cells, share
  for (const scope of ['personal','business']) {
    await go('/'+scope)
    await page.locator('.task-links a[href*="cn-owner-company"]').click()
    await layout('.owner-choices')
    const first = await page.locator('.owner .metrics dt').first().textContent()
    if (scope==='personal') {
      assert.equal(first,'个人税后实收')
      await wage.fill('371012.34')
      await dividend.fill('273456.78')
      cells = await table.textContent()
      assert.match(cells,/521,135\.29/)
    } else {
      assert.equal(first,'企业期末现金')
      assert.equal(await wage.inputValue(),'371012.34')
      assert.equal(await dividend.inputValue(),'273456.78')
      assert.equal(await table.textContent(),cells)
    }
    await page.locator('.owner-choices button').nth(2).click()
    await page.locator('[data-line=received]').scrollIntoViewIfNeeded()
    await shot(scope+'-owner')
    const reminder = page.locator('.planner-share')
    assert.match(await reminder.innerText(),/只含工具和视角/)
    await button('复制工具链接').click()
    const label = reminder.locator('[role=status]')
    await label.filter({hasText:'请手动复制'}).waitFor()
    share = (await label.innerText()).replace('请手动复制 ','')
    assert.equal(share,'/planners?tool=cn-owner-company&scope='+scope)
    assert.equal(new URL(page.url()).search,new URL(share,page.url()).search)
  }
  const event = page.waitForEvent('download')
  await button('下载 Markdown 报告').click()
  await (await event).saveAs(output+'-owner.md')
  const md = await readFile(output+'-owner.md','utf8')
  assert.match(md,/371,012\.34/)
  assert.doesNotMatch(md,/308,?765/)
  await page.emulateMedia({media:'print'})
  const printed = await table.locator('td').evaluateAll(nodes=>nodes.map(el=>[
    el.firstChild.textContent,el.querySelector('small').textContent,el.getBoundingClientRect().width,
  ]))
  assert.equal(printed.length,100)
  for (const [n,d,w] of printed) assert(w>0 && md.includes(n+'（'+d+'）'),n+d)
  await page.emulateMedia({media:'screen'})
  assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),snapshots),original)
  const storage = await page.evaluate(()=>({...sessionStorage}))
  assert(!/371012|273456|308765/.test(await page.evaluate(()=>JSON.stringify(localStorage))))
  const keys = Object.keys(storage).filter(k=>k.startsWith('taxatlas:planner:'))
  assert(keys.some(k=>k.includes('cn-owner-company') && /371012/.test(storage[k])))
  assert(keys.some(k=>k.includes('cn-smart-diagnostic') && /308765/.test(storage[k])))
  for (const [key,value] of Object.entries(storage)) {
    if (!key.includes('cn-owner-company')) assert.doesNotMatch(value,/371012|273456/)
    if (!key.includes('cn-smart-diagnostic')) assert.doesNotMatch(value,/308765/)
  }
  return { share, keys, printCells:printed.length }
}

export async function checkNewTab(context, origin, share) {
  const fresh = await context.newPage()
  fresh.setDefaultTimeout(6000)
  await fresh.goto(origin+share)
  assert.equal(await fresh.locator('#owner-wageB').inputValue(),'360000')
  await fresh.goto(origin+'/planners?tool=cn-smart-diagnostic')
  assert.equal(await fresh.getByRole('spinbutton',{name:/税前年薪/}).inputValue(),'240000')
  assert.equal(await fresh.evaluate(()=>sessionStorage.getItem('taxatlas:smart-snapshots:v1')),null)
  assert.doesNotMatch(await fresh.evaluate(()=>JSON.stringify([sessionStorage,localStorage])),/371012|273456|308765/)
  await fresh.close()
}
