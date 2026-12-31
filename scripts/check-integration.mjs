import { preview } from 'vite'
import { chromium } from 'playwright-core'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

import { checkGains, checkPeriods, checkResidency, checkSources, checkVat } from './check-regression.mjs'
import { checkZones, checkOwner, checkNewTab } from './check-zones.mjs'

const evidence = 'v310-dfcd85f.local/browser'
await mkdir(evidence, { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const unexpected = []
let browser
try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true })
  console.log('Local browser', browser.version(), origin)
  for (const width of [1440, 1280, 1024, 390, 360]) {
    const context = await browser.newContext({ viewport: { width, height: width===1440 ? 900 : 860 }, serviceWorkers: 'block', colorScheme: 'light' })
    const actual = {}
    const output = evidence+'/'+width
    let requests = 0
    context.on('page', p=>{
      p.on('console', msg=>{if(msg.type()==='error') unexpected.push(msg.text())})
      p.on('pageerror', err => unexpected.push(err.message))
      p.on('websocket', () => unexpected.push('websocket'))
    })
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    const log = (...items) => console.log(width, ...items)
    await context.route('**/*', route => {
      const req = route.request()
      const url = new URL(req.url())
      requests++
      if (/371012|273456|308765/.test(req.url()) || url.origin !== origin || req.method() !== 'GET' || ['fetch','xhr','ping'].includes(req.resourceType())) {
        unexpected.push(req.method() + ' ' + url.origin + ' ' + req.resourceType())
        return route.abort()
      }
      return route.continue()
    })
    const go = async path => {
      await page.goto(origin + path)
      await page.locator('#root').getByRole('button', {name:'全站搜索'}).first().waitFor()
    }
    const button = name => page.getByRole('button', { name }).first()
    const shot = name => page.screenshot({path:evidence+'/'+width+'-'+name+'.png'})
    async function layout(selector) {
      const target = page.locator(selector).first()
      await target.waitFor()
      const geometry = await target.evaluate(el => {
        const rect = el.getBoundingClientRect()
        return [document.documentElement.scrollWidth, rect.left, rect.right, rect.width]
      })
      assert(geometry[0] <= width && geometry[1] >= -1 && geometry[2] <= width+1 && geometry[3] > 0,
        selector + ' overflow ' + geometry)
      log('S3',selector,geometry)
    }
    await go('/')
    actual.shortcuts = []
    for (const path of ['/','/personal','/business']) {
      if(path!=='/') await go(path)
      await layout('.task-links')
      const geometry=await page.evaluate(()=>({
        overflow:document.documentElement.scrollWidth-innerWidth,
        heights:[...document.querySelectorAll('.task-links a,.topic-task,.zone-more a,.dual-topics a')].map(a=>a.getBoundingClientRect().height),
        headings:[...document.querySelectorAll('.entrances h2')].map(h=>h.getBoundingClientRect().bottom),
      }))
      assert.equal(geometry.overflow,0)
      if(width<=390) {
        assert(Math.min(...geometry.heights)>=40)
        if(path==='/') assert.equal(geometry.headings.filter(h=>h<800).length,2)
      }
      actual.shortcuts.push({path,...geometry})
    }
    await go('/')
    const slash = page.locator('dialog input:focus')
    await page.keyboard.press('/')
    assert.equal(await slash.inputValue(),'')
    await page.keyboard.insertText('年终奖')
    await page.keyboard.press('Enter')
    await page.waitForURL('**/library?*')
    actual.slashQuery = new URL(page.url()).searchParams.get('q')
    assert.equal(actual.slashQuery,'年终奖')
    await go('/')
    await page.keyboard.down('/')
    await slash.waitFor()
    await page.keyboard.down('/') // auto-repeat after dialog focus
    await page.keyboard.insertText('/') // separate beforeinput from the same shortcut
    await page.keyboard.up('/')
    assert.equal(await slash.inputValue(),'')
    await page.keyboard.press('/')
    assert.equal(await slash.inputValue(),'/')
    await page.keyboard.press('Escape')
    await slash.waitFor({state:'hidden'})
    const query = '小规模纳税人 季度30万'
    const search = page.getByLabel('全站搜索',{exact:true}).and(page.getByRole('textbox'))
    await search.press('/')
    await page.waitForURL(url=>url.searchParams.get('q')==='/')
    await page.locator('main .searchbar input[value="/"]').waitFor()
    assert.equal(await search.inputValue(),'/')
    assert.equal(await page.locator('dialog[open]').count(),0)
    log('DEF-V3-02',actual.slashQuery,'repeat, split input and literal slash passed')
    await search.fill('年终奖')
    await page.locator('.results a[href*="cn-salary-bonus"]').waitFor()
    await shot('home-search')
    await search.fill(query)
    await page.locator('.results a[href*="c5247434"]').waitFor()
    await page.locator('.results a[href*="cn-entity-switch"]').waitFor()
    await page.locator('.results a[href*="cn-vat-2026-core"]').waitFor()
    await page.keyboard.press('Enter')
    await layout('.atlas-hits')
    await page.locator('.atlas-hits a[href*="cn-entity-switch"]').waitFor()
    await button('切换深色模式').click()
    const dark = () => page.locator('html[data-theme=dark]').waitFor()
    await dark()
    await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog')
    const box = dialog.getByRole('textbox')
    for (const ref of ['财税〔2016〕101号','财税[2016]101号','财税2016年101号']) {
      await box.fill(ref)
      await dialog.locator('a[href*="c5203666"]').waitFor()
      await dialog.locator('a[href*="cn-iit-bonus-equity"]').waitFor()
    }
    await box.fill(query) // Restore the ordinary-language search.
    await layout('dialog .results')
    await shot('search-dark')
    await page.keyboard.press('Tab')
    assert(await dialog.evaluate(el => el.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON'))
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    await page.locator('.search-btn').focus()
    await page.keyboard.press('/')
    await dialog.locator('input:focus').waitFor()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    assert(await box.evaluate(el=>document.activeElement===el && el.matches(':focus-visible')))
    await page.keyboard.press('Escape')
    await page.locator('.search-btn:focus').waitFor()
    const lib = page.getByLabel('搜索知识库')
    await lib.fill('2026年第10号')
    await page.locator('.atlas-hits a[href*="c5247434"]').waitFor()
    const ref10 = await page.locator('.result-source a[href*="c5247434"]').innerText()
    assert.match(ref10,/财政部、税务总局/)
    await lib.fill(query)
    const tool = await page.locator('.atlas-hits a[href*="cn-entity-switch"]').getAttribute('href')
    const document10 = await page.locator('.result-source a[href*="c5247434"]').getAttribute('href')
    await page.locator('.atlas-hits a[href*="cn-vat-2026-core"]').first().waitFor()
    actual.T10 = { ref10, tool, document10 }
    actual.T09 = []
    for (const ref of ['财税〔2016〕101号','财税[2016]101号','财税2016年101号']) {
      await lib.fill(ref)
      const target = page.locator('.result-source a[href*="c5203666"]')
      await target.waitFor()
      assert.equal(await target.count(),1)
      const doc = await target.locator('strong').innerText()
      assert.match(doc,/财税〔2016〕101号/)
      const entry = await page.locator('.atlas-hits a[href*="cn-iit-bonus-equity"]').first().getAttribute('href')
      actual.T09.push({ ref, doc, entry })
    }
    await page.locator('.atlas-hits a[href*="c5203666"]').waitFor()
    await page.locator('.card-title').filter({hasText:'年终奖六大盲区'}).first().click()
    await layout('.entry .policy-list')
    actual.T11 = await checkPeriods(page)
    await shot('article')
    await page.locator('.entry .bookmark-button').click()
    await page.reload()
    await page.locator('.entry .bookmark-button[aria-pressed=true]').waitFor()
    await page.getByLabel('最近 6 个月平均在职人数').fill('100')
    const count = page.getByLabel('累计激励人数')
    actual.T07 = []
    for (const n of ['30','31']) {
      await count.fill(n)
      const status = page.locator('#people-result')
      const pass = await status.getAttribute('data-pass')
      assert.equal(pass,String(n==='30'))
      const message = await status.innerText()
      assert.doesNotMatch(message,/符合资格/)
      assert.equal(await page.locator('.equity-item input:checked').count(),0)
      actual.T07.push({ n, pass, message })
    }
    await count.fill('30')
    await page.getByText('人数条件通过，仍需核对其他条件。',{exact:true}).waitFor()
    await count.fill('31')
    await page.getByText(/人数条件不通过/).first().waitFor()
    await shot('headcount')
    await go('/compare?tab=wizard')
    const warning = page.getByRole('alert').filter({hasText:'中美居民身份冲突'})
    await warning.waitFor()
    assert((await warning.textContent()).includes('185 天'))
    actual.T08 = await checkResidency(page,warning)
    await shot('conflict')
    await page.getByLabel('美国当年停留天数').fill('30')
    await warning.waitFor({state:'hidden'})
    log('T07 T08 headcount and resident conflict updated')
    await go('/studio?tab=sources')
    await layout('.source-filter')
    actual.S1 = await checkSources(page)
    log('S1',actual.S1.counts,'data references',actual.S1.dataRefs)
    await button(/原文直链/).click()
    await page.getByLabel('筛选官方来源').fill('2026年第10号')
    await page.locator('.ps-list a[href*="c5247434"]').waitFor()
    await go('/studio?tab=expiry')
    await layout('.policy-list')
    for (const tab of ['jurisdiction','vat','accounting','dta']) {
      await go('/compare?tab='+tab)
      await layout('.table-shell')
      await page.locator('.table-shell').focus()
      await page.keyboard.press('ArrowRight')
      if (tab === 'vat') await shot('matrix')
    }
    await go('/compliance')
    await button(/一键判断合规风险/).click()
    await layout('main')
    await shot('compliance')
    assert.equal(await page.locator('meta[name=referrer]').getAttribute('content'),'no-referrer')
    assert.doesNotMatch(await page.locator('.cr-report').innerText(),/绿灯|已合规通过/)
    await button('外资 LLC 漏报 5472').click()
    assert.match(await page.getByLabel('精确日期').inputValue(), /^2026-/)
    await page.getByLabel('精确日期').fill('2026-12-31')
    await button(/一键判断合规风险/).click()
    const findings=page.locator('.cr-report')
    assert.equal(await findings.locator('a[href="https://www.irs.gov/instructions/i5472"]').count()>=1,true)
    await page.locator('#finding-us-5472 select').selectOption('todo')
    assert.match(await findings.innerText(),/待处理 1 项/)
    await page.emulateMedia({media:'print'})
    assert.match(await findings.innerText(),/核查进度 · 待处理/)
    await page.emulateMedia({media:'screen'})
    await button(/清空已选/).click()
    await button(/一键判断合规风险/).click()
    assert.match(await findings.innerText(),/事实未确认 2 项/)
    await page.locator('.cr-sites summary').click()
    await page.getByLabel('实际经营地',{exact:true}).selectOption('US-CA')
    await page.getByLabel('税务居民地',{exact:true}).selectOption('CN-MAINLAND')
    await page.getByLabel('精确日期').fill('2028-01-01')
    await button(/一键判断合规风险/).click()
    await layout('.cr-report')
    assert.match(await findings.innerText(),/来源覆盖缺口/)
    assert.equal(await findings.locator('#finding-cross-cn-us').count(),1)
    assert.equal(new URL(page.url()).hash,'')
    await button('清空自查草稿').click()
    log('T-10 Form 5472, progress, print, multi-region and coverage verified')
    await go('/planners?tool=cn-entity-switch')
    const sales = page.getByRole('spinbutton',{name:/全年不含税销售额/}).first()
    const metric = label => page.locator('dt').filter({hasText:label}).locator('..').locator('dd').first().innerText()
    await sales.fill('1200000')
    await sales.blur()
    assert.equal(await metric('经营主体代收增值税'),'¥12,000.00')
    assert.equal(await metric('经营主体附加税费'),'¥420.00')
    assert.equal(await metric('个体户净到手'),'¥931,428.50')
    await shot('vat')
    await checkVat(page,metric,sales,actual)
    await sales.fill('1200004')
    await sales.blur()
    assert.equal(await metric('经营主体代收增值税'),'¥12,000.04')
    log('T03 sales 1200000 → 1200004, collected VAT 12000 → 12000.04')
    await go('/planners?tool=us-invest-tax')
    actual.T12 = await checkGains(page)
    await shot('gains')
    for (const id of Object.keys(actual).filter(k=>k.startsWith('T')).sort()) log(id,JSON.stringify(actual[id]))
    actual.zones = await checkZones({page,go,layout,shot})
    await go('/planners?tool=cn-smart-diagnostic')
    await dark()
    const checkApplicability = async () => {
      const scope = page.locator('.planner-scope')
      await layout('.planner-scope')
      assert.deepEqual(await scope.locator('dt').allTextContents(),['适用对象','适用税年','计入税种','未计事项','来源可靠等级'])
      assert((await scope.locator('dd').allTextContents()).every(Boolean))
      assert(await scope.evaluate(el=>el.getBoundingClientRect().bottom <= innerHeight))
    }
    await checkApplicability()
    await layout('.cash-overview')
    const metrics = page.locator('.cash-pair')
    assert.match(await metrics.innerText(),/当年税负减少 21,680 元/)
    assert.match(await metrics.innerText(),/可支配现金减少 11,920 元/)
    assert((await metrics.boundingBox()).y < 860)
    const baseline = await metrics.locator('span').allTextContents()
    assert.deepEqual(baseline,['¥35,560 → ¥13,880','¥342,040 → ¥330,120'])
    log('S2 baseline',baseline)
    await shot('smart-default')
    await button(/暂存当前快照/).click()
    await page.evaluate(() => {
      const key = 'taxatlas:smart-snapshots:v1'
      const old = JSON.parse(sessionStorage.getItem(key))
      delete old[0].transaction
      delete old[0].annualSoleMaintenance
      sessionStorage.setItem(key, JSON.stringify(old))
    })
    await page.reload()
    const salary = page.getByRole('spinbutton', {name:/税前年薪/})
    await salary.fill('308765')
    await salary.blur()
    const current = async () => page.locator('.cash-overview h3,.cash-pair strong,.cash-pair span,.cash-details p').allTextContents()
    const data = await current()
    assert(!data.join(' ').includes('21,680 元'))
    actual.S2 = { baseline, modified:data }
    log('S2 modified',data)
    await metrics.scrollIntoViewIfNeeded()
    await shot('modified')
    // Exercise the actual manual export path without writing to the machine clipboard.
    await context.grantPermissions([])
    await button('复制 Markdown 摘要').click()
    const markdown = await page.locator('#report-copy').inputValue()
    for (const value of data) assert(markdown.includes(value),value)
    await writeFile(evidence+'/'+width+'-summary.md',markdown)
    await page.emulateMedia({media:'print'})
    assert.deepEqual(await current(),data)
    assert(await metrics.isVisible())
    await page.pdf({path:evidence+'/'+width+'-report.pdf',format:'A4'})
    await page.emulateMedia({media:'screen'})
    await button('关闭手动复制').click()
    await button('可支配现金优先').click()
    assert.match(await metrics.innerText(),/可支配现金不变/)
    await button('当期税负优先').click()
    actual.owner = await checkOwner({page,go,button,shot,layout,output})
    await go('/planners?tool=cn-smart-diagnostic&scope=business')
    assert.equal(await salary.inputValue(),'308765')
    assert.deepEqual(await current(),data)
    await button('复制 Markdown 摘要').click()
    assert.equal(await page.locator('#report-copy').inputValue(),markdown)
    await button('关闭手动复制').click()
    await button('恢复快照 1').click()
    assert.equal(await salary.inputValue(),'240000')
    // Exercise legacy unscoped URLs even after the business-scoped snapshot round trip.
    await go('/planners?tool=cn-smart-diagnostic')
    const opts = page.getByLabel('切换计算工具')
    await opts.locator('option').first().waitFor({state:'attached'})
    const ids = await opts.locator('option').evaluateAll(items => items.map(item => item.value))
    assert.equal(ids.filter(id=>id!=='cn-owner-company').length,11)
    assert.equal(ids.length,12)
    for (const id of ids) {
      if (await opts.isVisible()) await opts.selectOption(id)
      else await go('/planners?tool='+id)
      await page.waitForURL('**/planners?tool='+id)
      await checkApplicability()
      await page.getByText(id === 'cn-smart-diagnostic' ? '车/房公司化合规账本' : '合规防坑盾与法条依据',{exact:true}).first().waitFor()
      await layout('.tool-name')
    }
    log('S4 planners',ids.join(','))
    // This isolated context is discarded after the test. No user profile is opened.
    const draft = JSON.stringify({cn:{'smartPlanning.taxAdvHealthInsuranceAnnualCap':1800},us:{},entries:[]})
    await page.evaluate(raw => localStorage.setItem('taxatlas:studio:v1',raw),draft)
    await go('/planners?tool=cn-smart-diagnostic')
    const change = 'smartPlanning.taxAdvHealthInsuranceAnnualCap 2400 → 1800'
    assert((await page.locator('.rule-changes').innerText()).includes(change))
    await button('复制 Markdown 摘要').click()
    const custom = await page.locator('#report-copy').inputValue()
    assert(custom.includes('已自定义') && custom.includes(change))
    assert((await page.locator('.report-header').textContent()).includes(change))
    assert.equal(await page.evaluate(()=>localStorage.getItem('taxatlas:studio:v1')),draft)
    log('S1 S4 custom rule intact in storage, screen, print and Markdown')
    if (width === 1280) {
      let articles = 0, tables = 0
      for (const set of ['cn-tax','cn-accounting','us-tax','eu-crossborder']) {
        const {entries} = JSON.parse(await readFile('data/knowledge/'+set+'.json','utf8'))
        for (const entry of entries) {
          await go('/library?entry='+entry.id)
          const title = await page.locator('#entry-title').innerText()
          assert.equal(title,entry.title.replaceAll('**',''),entry.id)
          articles++
          if (entry.rateTable) {
            await page.locator('.entry table').first().waitFor()
            tables++
          }
        }
      }
      assert.deepEqual([articles,tables],[98,71])
      log('S4 articles',articles,'tables',tables)
    }
    await page.close()
    await checkNewTab(context,origin,actual.owner.share)
    await context.close()
    assert.deepEqual(unexpected,[])
    await writeFile(output+'-actual.json',JSON.stringify({ width, browser:browser.version(), requests, unexpected, ...actual },null,2))
    log('S2 S3 S4 sessions isolated, safe link',actual.owner.share,'local GET requests',requests)
  }
  assert.deepEqual(unexpected, [])
  console.log('S3/S4 PASS • no external requests, fetch, XHR, POST, WebSocket or page errors')
} finally {
  try {
    await browser?.close()
  } finally {
    server.httpServer.closeAllConnections()
    await server.close()
  }
  console.log('Browser and preview closed')
}
