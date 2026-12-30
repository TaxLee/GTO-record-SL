// Optional real-browser QA after make pages. Only serve the generated site on a random loopback port.
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const { resolve, extname, sep } = require('node:path')
const { chromium } = require(process.env.PW_DIR || 'playwright')
const current = resolve(__dirname, '../app/dist')
let root = current
const prefix = '/GTO-record-SL/'
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const file = resolve(root, path.slice(prefix.length) || 'index.html')
  try {
    assert(path.startsWith(prefix) && file.startsWith(root + sep))
    const body = await readFile(file)
    res.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store',
    }).end(body)
  } catch { res.writeHead(404).end() }
})
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first()
const input = page => page.getByLabel('输赢金额')
const key = 'pocket:decision:1.4'

async function ledger(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('pocket-log', 1)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const read = open.result.transaction('ledger').objectStore('ledger').get('main')
      read.onerror = () => reject(read.error)
      read.onsuccess = () => resolve(read.result)
      open.result.close()
    }
  }))
}

async function mobileNavigation(browser, url, errors) {
  const ctx = await browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 392, height: 658 } })
  ctx.setDefaultTimeout(6000)
  const p = await ctx.newPage()
  p.on('pageerror', e => errors.push(e.message))
  await p.goto(url)
  await input(p).waitFor()
  // Simulate the host badge at the size seen on a phone. No third-party script is loaded.
  await p.evaluate(() => {
    const badge = document.createElement('div')
    badge.id = 'test-badge'
    badge.style.cssText = 'position:fixed;right:16px;bottom:16px;width:171px;height:38px;z-index:2147483647'
    document.body.appendChild(badge)
  })
  const tabs = p.locator('nav button')
  async function checkTargets() {
    assert.deepEqual(await tabs.allTextContents(), ['记账', '历史', '复盘', '统计', '学习'])
    assert(await tabs.evaluateAll(buttons => {
      const badge = document.getElementById('test-badge').getBoundingClientRect()
      return buttons.every(b => {
        const r = b.getBoundingClientRect()
        return r.top >= 0 && r.bottom <= badge.top && b.offsetHeight >= 44 && b.offsetWidth >= 44 &&
          b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
    }), 'Each tab must remain visible and tappable above the badge')
  }
  await checkTargets()
  await input(p).focus()
  await p.setViewportSize({ width: 320, height: 340 })
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  assert(await p.evaluate(() => window.scrollY > 0))
  await checkTargets()
  for (const name of ['历史', '复盘', '统计', '学习', '记账']) {
    await tabs.filter({ hasText: name }).tap()
    await p.locator('nav [aria-current=page]').filter({ hasText: name }).waitFor()
    await checkTargets()
  }
  await ctx.close()
  console.log('OK mobile navigation with badge, scroll, focused input and five tab changes')
}

// Keep the same origin and profile. Disable service workers only in this test
// so a stale page shell cannot simulate a successful version switch.
async function versions(browser, url, stable, errors) {
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  ctx.setDefaultTimeout(7000)
  const p = await ctx.newPage()
  p.on('pageerror', e => errors.push(e.message))
  const data = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)), key)
  const visit = async dir => {
    root = dir
    await p.goto('about:blank')
    await p.goto(url + '#depth')
    return p.locator('script[type=module]').first().getAttribute('src')
  }
  root = stable
  await p.goto(url)
  await input(p).fill('32')
  await button(p, '保存记录').click()
  await p.locator('.toast').filter({ hasText: '已保存' }).waitFor()
  await p.waitForFunction(() => !document.querySelector('[aria-label=输赢金额]').value)
  // v1.7 reports success before commit. A read on the same store waits for it.
  assert.equal((await ledger(p))?.version, 1)
  const previous = await visit(stable)
  await p.locator('.depth17 .ev-pair button').first().click()
  await p.locator('.ev-choices button').first().click()
  await p.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.log.length === 1, key)
  const old = await data()
  assert.equal((await ledger(p)).data.sessions[0].quick, 3200)
  assert.notEqual(await visit(current), previous)
  await button(p, /^继续/).click()
  await p.locator('.ev-answer').first().waitFor()
  assert.deepEqual(await data(), old)
  await button(p, '下一题').click()
  await p.locator('.ev-choices button').first().click()
  await p.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.log.length === 2, key)
  const latest = await data()
  await p.goto(url)
  await input(p).fill('19')
  await button(p, '保存记录').click()
  await p.locator('.toast').filter({ hasText: '已保存' }).waitFor()
  assert.equal(await visit(stable), previous)
  await button(p, /^继续/).click()
  await p.locator('.ev-answer').first().waitFor()
  assert.deepEqual(await data(), latest)
  assert.deepEqual((await ledger(p)).data.sessions.map(s => s.quick), [1900, 3200])
  assert.deepEqual(errors, [])
  await ctx.close()
  console.log('OK v1.7 → v1.8 → v1.7 ledger and answered EV round on one origin')
}

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + server.address().port + prefix
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined })
  const errors = []
  try {
    console.log('Chromium', browser.version())
    await mobileNavigation(browser, url, errors)
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    context.setDefaultTimeout(6000)
    context.on('page', p => p.on('pageerror', e => errors.push(e.message)))
    const a = await context.newPage()
    const b = await context.newPage()
    await b.setViewportSize({ width: 1280, height: 900 })
    await Promise.all([a, b].map(async p => { await p.goto(url); await input(p).waitFor() }))
    await a.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await a.bringToFront()
    await input(a).fill('10')
    await b.reload()
    await input(b).fill('20')
    await button(a, '保存记录').click()
    await a.locator('.toast').filter({ hasText: '已保存' }).waitFor()
    await b.bringToFront()
    await button(b, '保存记录').click()
    await b.locator('.fail').waitFor()
    const [file] = await Promise.all([b.waitForEvent('download'), button(b, '导出当前内容').click()])
    assert.equal(file.suggestedFilename(), 'Pocket-recovery.json')
    const copy = JSON.parse(await readFile(await file.path(), 'utf8'))
    assert.deepEqual(copy.data.sessions.map(s => s.quick), [2000])
    await button(b, '重新打开').click()
    await input(b).waitFor()
    assert.equal(await input(b).inputValue(), '20')
    const live = await ledger(b)
    assert.equal(live.version, 1)
    assert.deepEqual(live.data.sessions.map(s => s.quick), [1000])
    console.log('OK ledger conflict, recovery export, draft, reload and persisted version')
    await Promise.all([a, b].map(async p => {
      await p.goto(url + '#depth')
      await p.locator('.depth17 .ev-pair button').first().waitFor()
      assert(await p.evaluate(() => !!navigator.locks))
    }))
    await a.bringToFront()
    await a.locator('.depth17 .ev-pair button').first().click()
    await a.locator('.ev-choices button').first().click()
    await a.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.log.length === 1, key)
    await b.bringToFront()
    await button(b, '载入最新进度').click()
    await button(b, /^继续/).click()
    await b.locator('.ev-answer').first().waitFor()
    await b.goto(url + '#full')
    await b.waitForFunction(() => document.querySelector('.ev-sort15 select')?.value === 'F40')
    await b.goBack()
    await b.waitForFunction(() => document.querySelector('.ev-sort15 select')?.value === 'D100')
    await context.setOffline(true)
    await b.reload()
    await button(b, /^继续/).click()
    await b.locator('.ev-answer').first().waitFor()
    assert.equal(await b.evaluate(k => JSON.parse(localStorage.getItem(k)).log.length, key), 1)
    assert.deepEqual(errors, [])
    console.log('OK Web Locks, two-tab EV reload, #depth / #full / back and offline resume')
    await context.close()
    if (process.env.PW_STABLE) await versions(browser, url, resolve(process.env.PW_STABLE), errors)
  } finally { await browser.close() }
}
run().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => server.close())
