// Optional real-browser QA after make pages. Only serve the generated site on a random loopback port.
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const { resolve, extname, sep } = require('node:path')
const { chromium } = require(process.env.PW_DIR || 'playwright')
const current = resolve(__dirname, '../app/dist')
let root = current
const prefix = '/GTO-record-SL/'
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.webp': 'image/webp',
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
  await button(p, '快速记账').waitFor()
  assert(await input(p).isHidden())
  // Simulate the host badge at the size seen on a phone. No third-party script is loaded.
  await p.evaluate(() => {
    document.documentElement.setAttribute('data-netlify', '')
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
  await button(p, '快速记账').tap()
  await input(p).fill('17')
  const container = p.locator('#root')
  await container.evaluate(el => { el.scrollTop = el.scrollHeight })
  assert(await container.evaluate(el => el.scrollTop > 0))
  await checkTargets()
  // The header intentionally scrolls with the page below 500px of height.
  await p.setViewportSize({ width: 320, height: 340 })
  await container.evaluate(el => { el.scrollTop = 0 })
  await checkTargets()
  for (const name of ['历史', '复盘', '统计', '学习', '记账']) {
    await tabs.filter({ hasText: name }).tap()
    await p.locator('nav [aria-current=page]').filter({ hasText: name }).waitFor()
    await checkTargets()
  }
  assert.equal(await input(p).inputValue(), '17')
  const aboveBadge = async locator => {
    await locator.scrollIntoViewIfNeeded()
    assert(await locator.evaluate(el => {
      const r = el.getBoundingClientRect()
      return r.bottom <= document.querySelector('#test-badge').getBoundingClientRect().top &&
        el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    }), 'Control must remain tappable above the badge')
  }
  await p.setViewportSize({ width: 392, height: 658 })
  await button(p, '保存记录').tap()
  await p.locator('.toast').filter({ hasText: '已保存' }).waitFor()
  assert(await input(p).isHidden())
  await aboveBadge(button(p, '撤销'))
  await button(p, '撤销').tap()
  await p.locator('.toast').filter({ hasText: '已撤销' }).waitFor()
  await button(p, '关闭').tap()
  await button(p, '复盘').tap()
  await button(p, /^独立复盘/).tap()
  await button(p, '记录一手').tap()
  await p.locator('main:visible .pc-trigger').nth(1).tap()
  for (const [width, height] of [[392, 658], [844, 390]]) {
    await p.setViewportSize({ width, height })
    await aboveBadge(p.locator('.pc-deck button').last())
    await aboveBadge(button(p, '完成选牌'))
  }
  await button(p, '完成选牌').tap()
  await ctx.close()
  console.log('OK mobile tabs, draft, save, undo and portrait/landscape picker above badge')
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
  await input(p).fill('19')
  await button(p, '数据与设置').click()
  await button(p, '松石绿').click()
  const previous = await visit(stable)
  await p.locator('.depth17 .ev-pair button').first().click()
  await p.locator('.ev-choices button').first().click()
  await p.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.log.length === 1, key)
  const old = await data()
  assert.equal((await ledger(p)).data.sessions[0].quick, 3200)
  assert.notEqual(await visit(current), previous)
  assert.equal(await p.locator('html').getAttribute('data-theme'), 'jade')
  await button(p, /^继续/).click()
  await p.locator('.ev-answer').first().waitFor()
  assert.deepEqual(await data(), old)
  await button(p, '下一题').click()
  await p.locator('.ev-choices button').first().click()
  await p.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.log.length === 2, key)
  const latest = await data()
  await p.goto(url)
  assert.equal(await input(p).inputValue(), '19')
  await button(p, '保存记录').click()
  await p.locator('.toast').filter({ hasText: '已保存' }).waitFor()
  assert.equal(await visit(stable), previous)
  assert.equal(await p.locator('html').getAttribute('data-theme'), 'jade')
  assert.equal(await p.evaluate(() => localStorage.getItem('pocket:v1:quick:new')), null)
  await button(p, /^继续/).click()
  await p.locator('.ev-answer').first().waitFor()
  assert.deepEqual(await data(), latest)
  assert.deepEqual((await ledger(p)).data.sessions.map(s => s.quick), [1900, 3200])
  assert.deepEqual(errors, [])
  await ctx.close()
  console.log('OK v1.7.1 → v1.8 → v1.7.1 ledger, draft, theme and answered EV round on one origin')
}

// Compare both builds in fresh profiles, without touching real storage.
async function skins(browser, url, stable, errors) {
  const shots = new Map()
  for (const dir of [stable, current]) {
    root = dir
    for (const width of [390, 1280]) {
      const ctx = await browser.newContext({
        serviceWorkers: 'block', colorScheme: 'dark', reducedMotion: 'reduce', viewport: { width, height: 844 },
      })
      ctx.setDefaultTimeout(7000)
      const p = await ctx.newPage()
      p.on('pageerror', e => errors.push(e.message))
      p.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
      await p.goto(url)
      const theme = () => p.locator('html').getAttribute('data-theme')
      await button(p, '快速记账').waitFor()
      assert.equal(await theme(), 'blue')
      const compare = async label => {
        await p.mouse.move(0, 0)
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        const path = process.env.PW_SHOTS && resolve(process.env.PW_SHOTS, (dir === stable ? 'stable-' : 'port-') + label + '.png')
        const shot = await p.screenshot({ path, animations: 'disabled', fullPage: true })
        if (dir === stable) shots.set(label, shot)
        else assert(shot.equals(shots.get(label)), 'Screenshot differs at ' + label)
      }
      for (const [name, id] of [['晴空蓝', 'blue'], ['松石绿', 'jade'], ['暖沙金', 'sand'], ['深夜蓝', 'night']]) {
        await button(p, '数据与设置').click()
        await button(p, name).click()
        assert.equal(await theme(), id)
        await p.reload()
        await button(p, '快速记账').waitFor()
        assert.equal(await theme(), id)
        assert.equal(await input(p).isVisible(), width > 815)
        await compare(width + '-' + id)
        if (id === 'blue') {
          const tabs = p.locator('nav button')
          for (let index = 1; index <= 4; index++) {
            await tabs.nth(index).click()
            await p.locator('nav [aria-current=page]').filter({ hasText: await tabs.nth(index).textContent() }).waitFor()
            await compare(width + '-tab-' + index)
          }
          await tabs.first().click()
        }
      }
      await ctx.close()
    }
  }
  assert.deepEqual(errors, [])
  console.log('OK four skins on mobile and desktop, default, reload and 16 identical screenshots covering all five tabs')
}

async function jackpot(browser, url, errors) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 845 }, reducedMotion: 'no-preference' })
  ctx.setDefaultTimeout(6000)
  const p = await ctx.newPage()
  p.on('pageerror', e => errors.push(e.message))
  await p.goto(url + '#settings')
  await button(p, '爆金币').click()
  await button(p, '更新日志').click()
  await p.locator('.releases details[open]').waitFor()
  await p.locator('.releases summary').nth(1).click()
  assert.equal(await p.locator('.releases details[open]').count(), 2)
  await button(p, '记账').click()
  await button(p, '快速记账').click()
  await input(p).fill('88')
  await button(p, '保存记录').click()
  await p.locator('.coinBurst').waitFor({ state: 'attached' })
  assert.equal(await p.locator('.coinBurst i').count(), 15)
  await p.locator('.coinBurst').waitFor({ state: 'detached' })
  await p.goto(url + '#history')
  await p.locator('.historyTools input').check()
  assert.equal(await p.locator('.historyRow input:checked').count(), 1)
  p.once('dialog', d => d.accept())
  await p.locator('.historyDelete').click()
  await p.locator('.toast').filter({ hasText: '已删除 1 场记录' }).waitFor()
  assert.equal((await ledger(p)).data.sessions.length, 0)
  await button(p, '撤销').click()
  await p.locator('.historyRow').waitFor()
  assert.equal((await ledger(p)).data.sessions[0].quick, 8800)
  await p.goto(url + '#updates')
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await ctx.setOffline(true)
  await p.reload()
  await p.locator('.releases').waitFor()
  assert.equal(await p.locator('html').getAttribute('data-theme'), 'jackpot')
  await button(p, '记账').click()
  assert(await p.locator('.summary').evaluate(async el => {
    const img = new Image()
    img.src = getComputedStyle(el, '::after').backgroundImage.split('"')[1]
    await img.decode()
    return img.naturalWidth > 0
  }))
  assert.deepEqual(errors, [])
  await ctx.close()
  console.log('OK jackpot effect, history selection, delete, undo and offline updates with artwork')
}

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + server.address().port + prefix
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined })
  const errors = []
  try {
    console.log('Chromium', browser.version())
    await mobileNavigation(browser, url, errors)
    await jackpot(browser, url, errors)
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    context.setDefaultTimeout(6000)
    context.on('page', p => p.on('pageerror', e => errors.push(e.message)))
    const a = await context.newPage()
    const b = await context.newPage()
    await b.setViewportSize({ width: 1280, height: 900 })
    await Promise.all([a, b].map(async p => { await p.goto(url); await button(p, '快速记账').waitFor() }))
    await button(a, '快速记账').click()
    await input(b).waitFor()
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
    assert.equal(await b.locator('.home').getAttribute('data-quick'), 'true')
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
    if (process.env.PW_STABLE) {
      const stable = resolve(process.env.PW_STABLE)
      await skins(browser, url, stable, errors)
      await versions(browser, url, stable, errors)
    }
  } finally { await browser.close() }
}
run().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => server.close())
