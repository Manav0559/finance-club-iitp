import { chromium } from 'playwright-core'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { headers } from './headers.mjs'
import { createTestApp } from '../backend/test-helper.mjs'

// Use the real JS and database-backed API without starting a public listener.
const origin = 'http://localhost:8787'
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const responseHeaders = Object.fromEntries(headers.map(({key, value}) => [key, value]))
const issues = []
const app = await createTestApp()
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })

async function open(width, reducedMotion = 'reduce') {
  const page = await browser.newPage({
    viewport: { width, height: 840 },
    reducedMotion,
    colorScheme: 'dark',
    timezoneId: 'UTC', // exercise the event editor's IST conversion
  })
  page.setDefaultTimeout(6000)
  page.on('pageerror', err => issues.push(err.message))
  page.on('console', msg => {
    if (msg.type() === 'error') issues.push(msg.text())
  })
  if(process.env.DEBUG_QA){
    page.on('pageerror',console.error)
    page.on('response',async r=>{if(r.status()>=400)console.error(r.status(),r.url(),await r.text().catch(()=>''))})
    page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  }
  await page.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    assert.equal(url.origin, origin)
    const path = url.pathname
    if (path.startsWith('/api/')) {
      const res = await app.fetch(new Request(url, {
        method: req.method(), headers: await req.allHeaders(), body: req.postDataBuffer(),
      }), '127.0.0.1')
      return route.fulfill({
        body: Buffer.from(await res.arrayBuffer()), headers: Object.fromEntries(res.headers), status: res.status,
      })
    }
    const asset = path === '/' ? 'index.html' : path.slice(1)
    assert.match(asset, /^(?:(?:assets|vendor)\/)?[\w-][\w.-]*$/)
    return route.fulfill({
      path: asset === 'axe.min.js' ? axePath : fileURLToPath(new URL('../finance/' + asset, import.meta.url)),
      headers: responseHeaders,
    })
  })
  return page
}

async function check(page, label) {
  await page.evaluate(async () => { await document.fonts.ready })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (overflow > 1) issues.push(`${label}: ${overflow}px horizontal overflow`)
  if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({ url: '/axe.min.js' })
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
    return result.violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => [n.target, n.failureSummary])])
  })
  for (const violation of violations) issues.push(label + ' ' + JSON.stringify(violation))
}

async function navigation(page, width) {
  assert.equal(await page.isVisible('#pause-scene'), false)
  const moving = await page.locator('.cube').evaluateAll(cubes => cubes.some(c => c.getAnimations().length))
  assert.equal(moving, false, 'cubes must respect reduced motion')
  if (width < 930) {
    await page.click('.nav-toggle')
    assert.ok(await page.isVisible('#navigation'))
    await page.keyboard.press('Escape')
    assert.equal(await page.isVisible('#navigation'), false)
    assert.equal(await page.locator('.nav-toggle:focus').count(), 1)
  }
  const localTargets = await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')]
    .filter(link => link.hash && !document.getElementById(link.hash.slice(1))).map(link => link.hash))
  assert.deepEqual(localTargets, [], 'missing landing links')
}

async function animation() {
  const page = await open(1280, 'no-preference')
  await page.goto(origin + '/')
  const cubes = page.locator('.cube')
  const durations = await cubes.evaluateAll(nodes => nodes.map(n => getComputedStyle(n).animationDuration))
  assert.ok(new Set(durations).size > 1, 'cubes must have independent animation periods')
  for (const state of ['paused', 'running']) {
    await page.click('#pause-scene')
    const states = await cubes.evaluateAll(nodes => nodes.map(n => getComputedStyle(n).animationPlayState))
    assert.ok(states.every(s => s === state), 'animation state ' + state)
  }
  // The hero must stay visible without GPU acceleration, in both themes.
  await page.evaluate(() => document.documentElement.classList.add('no-gl'))
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') {
      await page.click('#theme-toggle')
      await page.waitForSelector('html[data-theme=light]')
    }
    const image = await page.locator('#scene').evaluate(n => getComputedStyle(n).backgroundImage)
    assert.ok(image.includes('candles-' + theme + '.webp'))
    assert.ok(await page.isVisible('#scene'))
  }
  await page.close()
}

async function themeReveal(width) {
  const page = await open(width, 'no-preference')
  await page.goto(origin + '/club.html')
  const button = page.locator('#theme-toggle')
  for (const theme of ['light', 'dark']) {
    if (theme === 'light') await button.click()
    else await button.press('Enter')
    await page.waitForFunction(() =>
      getComputedStyle(document.documentElement, '::view-transition-new(root)').animationName === 'reveal-theme')
    const info = await button.evaluate(button => {
      const root = document.documentElement
      const style = getComputedStyle(root, '::view-transition-new(root)')
      const {x,y,width,height} = button.getBoundingClientRect()
      const cx = x + width/2, cy = y + height/2
      return {
        time: style.animationDuration, clip: style.clipPath,
        origin: root.style.getPropertyValue('--reveal-origin'),
        center: cx + 'px ' + cy + 'px',
        radius: parseFloat(root.style.getPropertyValue('--reveal-radius')),
        farthest: Math.max(...[0,innerWidth].flatMap(x => [0,innerHeight].map(y => Math.hypot(x-cx,y-cy))))
      }
    })
    assert.equal(info.time, '0.9s')
    assert.match(info.clip, /^circle\(/)
    assert.equal(info.origin, info.center)
    assert.equal(info.radius, Math.ceil(info.farthest))
    await page.waitForSelector('html.theme-reveal', {state:'detached'})
    assert.equal(await page.getAttribute('html','data-theme'), theme)
  }
  await button.click()
  await page.waitForSelector('html[data-theme=light]')
  await button.click()
  await page.waitForSelector('html[data-theme=dark]:not(.theme-reveal)')
  await page.reload()
  assert.equal(await page.getAttribute('html','data-theme'), 'dark')
  await page.evaluate(() => { document.startViewTransition = undefined })
  await button.click()
  assert.equal(await page.locator('html[data-theme=light]:not(.theme-reveal)').count(), 1)
  await page.close()
  console.log('Passed circular theme reveal, keyboard, interruption and fallback at ' + width)
}

async function roadmap(page) {
  await page.waitForSelector('#investing-1')
  if (await page.isVisible('.menu')) await page.click('.menu')
  await page.fill('#find', 'Guesstimates')
  await page.click('#hits a[href="#consulting-4"]')
  await page.waitForSelector('#consulting-4')
  assert.equal(await page.inputValue('#find'), '')
  assert.equal(await page.getAttribute('.menu', 'aria-expanded'), 'false')
}

async function workflow() {
  const admin = await open(1280)
  await admin.goto(origin + '/api/studio')
  await admin.fill('#login [name=username]', app.username)
  await admin.fill('#login [name=password]', app.password)
  await admin.click('#login button')
  await admin.click('#create')
  await admin.selectOption('#edit [name=type]', 'event')
  const start = new Date(Date.now() + 86400000).toISOString().slice(0, 10) + 'T18:30'
  const title = 'Finance & strategy workshop'
  for (const [name, value] of Object.entries({
    title, summary: 'A short programme for new members.', body: 'Introduction to the club.',
    startsAt: start, capacity: '12', venue: 'Lecture Hall 1',
  })) await admin.fill(`#edit [name=${name}]`, value)
  await admin.check('#edit [name=registrationOpen]')
  await admin.check('#edit [name=submit]')
  await admin.fill('#edit [name=deadline]', start)
  await check(admin, 'event editor')
  await admin.click('#preview')
  assert.equal(await admin.textContent('#sample h1'), title)
  await admin.keyboard.press('Escape')
  await admin.click('#publish')
  await admin.locator('#entries h2', {hasText: title}).waitFor()
  const visitor = await open(375)
  await visitor.goto(origin + '/club.html?type=event')
  const phases = await visitor.evaluate(async () => {
    const { phase } = await import('/api.js')
    const p = { startsAt: new Date(1000).toISOString(), settings: { endsAt: new Date(3000).toISOString() } }
    const stages = [999, 1000, 2999, 3000].map(time => phase(p, time))
    p.settings.cancelled = true
    return [...stages, phase(p, 2000)]
  })
  assert.deepEqual(phases, ['Upcoming', 'Running', 'Running', 'Past', 'Cancelled'])
  await visitor.fill('#search', 'strategy')
  await visitor.locator('#feed a', {hasText: title}).click()
  await visitor.waitForSelector('#join:not([hidden])')
  assert.match(await visitor.textContent('#where'), /0?6:30\s*pm IST/i)
  await check(visitor, 'event registration')
  await visitor.fill('#join [name=name]', 'Sample Attendee')
  await visitor.fill('#join [name=email]', 'attendee@example.org')
  await visitor.click('#join button')
  await visitor.locator('#join').waitFor({ state: 'hidden' })
  await visitor.waitForSelector('#receipt:visible')
  const receipt = await visitor.inputValue('#code')
  assert.ok(receipt.length >= 20)
  await visitor.setInputFiles('#send [name=work]', {
    name: 'case.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nA case study\n%%EOF')
  })
  await visitor.click('#send button')
  await visitor.waitForSelector('#response:has-text("Submission received")')
  await check(visitor, 'submission receipt')
  await admin.click('#refresh')
  await admin.getByRole('button', { name: 'Attendance (1)' }).click()
  await admin.getByRole('button', { name: 'Check in', exact: true }).click()
  await admin.getByRole('button', { name: 'Undo check-in' }).waitFor()
  assert.match(await admin.textContent('#counts'), /1 checked in/)
  await check(admin, 'roster')
  await admin.click('#guests button:has-text("Review")')
  await admin.selectOption('#modal [name=status]', 'Selected')
  await admin.fill('#modal [name=feedback]', 'Clear analysis')
  await admin.fill('#modal [name=place]', '1')
  await admin.fill('#modal [name=score]', '93')
  await admin.fill('#modal [name=publicLabel]', 'Team Alpha')
  await admin.click('#modal form button')
  await admin.waitForSelector('#guests :text("Selected")')
  await visitor.click('#check')
  await visitor.waitForSelector('#response:has-text("not available yet")')
  await admin.click('#done')
  await admin.click('#entries button:has-text("Edit")')
  await admin.fill('#edit [name=announcement]', 'Congratulations!')
  await admin.check('#edit [name=resultsPublished]')
  await admin.click('#publish')
  await admin.waitForSelector('#entries:visible')
  await visitor.reload()
  await visitor.waitForSelector('.outcome:has-text("Team Alpha")')
  assert.doesNotMatch(await visitor.textContent('#reader'), /Clear analysis|attendee@/)
  await visitor.fill('#code', receipt)
  await visitor.click('#check')
  await visitor.waitForSelector('#response:has-text("Clear analysis")')
  assert.match(await visitor.textContent('#response'), /Score 93/)
  await admin.click('[data-group=users]')
  await admin.click('#new-role')
  await admin.fill('#modal [name=name]', 'Programme lead')
  await admin.selectOption('#modal [name=investing]', 'edit')
  await admin.selectOption('#modal [name=consulting]', 'view')
  await admin.selectOption('#modal [name=product]', 'edit')
  await admin.click('#modal form button')
  await admin.waitForSelector('#roles :text("Programme lead")')
  await admin.click('#invite')
  await admin.fill('#modal [name=username]', 'investing_lead')
  await admin.selectOption('#modal [name=roleId]', {label:'Programme lead'})
  await admin.click('#modal form button')
  await admin.waitForSelector('#modal code')
  const key=await admin.textContent('#modal code')
  await admin.click('#dismiss')
  await admin.waitForSelector('#editors :text("investing_lead")')
  await check(admin,'people and roles')
  if(process.env.DEBUG_QA)await admin.screenshot({path:'.test-output/roles.png'})
  const editor = await open(375)
  await editor.goto(origin + '/api/studio')
  await editor.fill('#login [name=username]', 'investing_lead')
  await editor.fill('#login [name=password]', key)
  await editor.click('#login button')
  await editor.fill('#change [name=password]', app.password)
  await editor.fill('#change [name=repeat]', app.password)
  await editor.click('#change button')
  await editor.waitForSelector('#entries > *')
  assert.equal(await editor.isVisible('[data-group=users]'), false)
  assert.doesNotMatch(await editor.textContent('#entries'), /Finance & strategy/)
  await editor.click('[data-group=learn]')
  await editor.click('#create')
  await editor.selectOption('#edit [name=type]', 'course')
  assert.deepEqual(await editor.locator('#edit [name=wing] option').allTextContents(),['Investing','Product Management'])
  await editor.fill('#edit [name=title]', 'Portfolio foundations')
  await editor.fill('#edit [name=summary]', 'Build a portfolio')
  await editor.fill('#edit [name=body]', 'Study course')
  await editor.click('#add-step')
  await editor.fill('#steps input:first-of-type', 'Risk and return')
  await check(editor, 'mobile course editor')
  await editor.click('#publish')
  await editor.waitForSelector('#entries:has-text("Portfolio foundations")')
  await visitor.goto(origin + '/roadmap.html#investing-1')
  await visitor.waitForSelector('#wing-library:has-text("Portfolio foundations")')
  await visitor.goto(origin + '/roadmap.html#consulting-1')
  await visitor.waitForSelector('#consulting-1')
  assert.doesNotMatch(await visitor.textContent('#wing-library'), /Portfolio foundations/)
  await admin.click('[data-group=all]')
  await admin.click('#refresh')
  await admin.waitForSelector('#entries:has-text("Portfolio foundations")')
  if (process.env.DEBUG_QA) {
    await admin.screenshot({path:'.test-output/studio.png'})
    await editor.screenshot({path:'.test-output/studio-mobile.png'})
  }
  await check(editor, 'wing account home')
  await admin.click('#theme-toggle')
  await admin.waitForSelector('html[data-theme=light]')
  await check(admin, 'master account light theme')
  await editor.click('#entries button:has-text("Hide")')
  await editor.waitForSelector('#entries button:has-text("Show")')
  assert.equal(await editor.isVisible('[data-group=trash]'),false)
  assert.equal(await editor.isVisible('#entries button:has-text("Delete forever")'),false)
  editor.once('dialog',dialog=>dialog.accept())
  await editor.click('#entries button:has-text("Move to trash")')
  await editor.waitForSelector('#notice:has-text("Moved to trash")')
  await admin.click('[data-group=trash]')
  await admin.waitForSelector('#removed:has-text("Portfolio foundations")')
  await check(admin,'recovery')
  await admin.click('#removed button:has-text("View")')
  await admin.waitForSelector('#modal:has-text("Portfolio foundations")')
  await admin.click('#dismiss')
  if(process.env.DEBUG_QA)await admin.screenshot({path:'.test-output/trash.png'})
  admin.once('dialog',dialog=>dialog.accept())
  await admin.click('#removed button:has-text("Restore")')
  await admin.waitForSelector('#notice:has-text("Restored")')
  await admin.click('[data-group=all]')
  await admin.waitForSelector('#entries button:has-text("Show")')
  admin.once('dialog',dialog=>dialog.accept())
  await admin.click('#entries button:has-text("Show")')
  await admin.waitForSelector('#notice:has-text("visible")')
  await admin.click('[data-group=activity]')
  await admin.waitForSelector('#timeline:has-text("Restored entry")')
  await editor.close()
  await visitor.close()
  const logout = admin.waitForResponse(origin + '/api/logout')
  await admin.click('#logout')
  assert.ok((await logout).ok())
  await admin.waitForSelector('#gate')
  assert.equal(await admin.locator('#guests').count(), 0)
  await admin.close()
  console.log('Passed event, attendance, file upload, review, results, wing accounts, course and sign-out flow')
}

try {
  await workflow()
  await animation()
  for (const width of [375, 1280]) {
    await themeReveal(width)
    const page = await open(width)
    for (const theme of ['dark', 'light']) {
      for (const path of ['/', '/roadmap.html#investing-1', '/club.html', '/api/studio']) {
        await page.goto(origin + path)
        if (path === '/' && theme === 'light') await page.click('#theme-toggle')
        assert.equal(await page.getAttribute('html', 'data-theme'), theme)
        assert.equal(await page.locator('html.theme-reveal').count(), 0, 'respect reduced motion')
        if (path === '/club.html') await page.waitForSelector('#history a')
        await check(page, width + ' ' + theme + ' ' + path)
        if (path === '/') await navigation(page, width)
        if (path.startsWith('/roadmap')) await roadmap(page)
      }
    }
    await page.close()
  }
  assert.equal(issues.length, 0, issues.join('\n'))
  console.log('Passed CSP, navigation, responsive layout, theme, animation and axe checks')
} finally {
  await browser.close()
  await app.close()
}
