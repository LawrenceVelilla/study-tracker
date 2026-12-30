// Run after `npm run build`: node tests/e2e.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron } from 'playwright-core'

const root = fileURLToPath(new URL('..', import.meta.url))
const executablePath = createRequire(import.meta.url)('electron')
const plan = JSON.parse(readFileSync(join(root, 'seed/plan.json'), 'utf8'))
const WED = '2027-01-20'
const MID_BLOCK = '2027-01-20T19:30:00-06:00'
const temps = []
let passed = 0
const failures = []

const tempDir = () => { const d = mkdtempSync(join(tmpdir(), 'study-tracker-e2e-')); temps.push(d); return d }

async function check(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`) }
  catch (e) { failures.push(name); console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 12).join('\n     ')}`) }
}

/** Poll, because writes go through IPC and then a re-render. */
async function until(read, want, what) {
  let got
  for (let i = 0; i < 50; i++) {
    got = await read()
    if (got === want) return
    await new Promise((r) => setTimeout(r, 100))
  }
  assert.equal(got, want, what)
}

async function withApp(label, data, now, fn) {
  const env = { ...process.env, STUDY_TRACKER_DATA: data, STUDY_TRACKER_NOW: now }
  delete env.ELECTRON_RUN_AS_NODE
  let app
  const errors = []
  await check(`${label}: launches`, async () => {
    // Chromium's own files go to a second temp folder, never the real userData.
    app = await _electron.launch({ executablePath, args: [root, `--user-data-dir=${tempDir()}`], env, timeout: 30000 })
  })
  if (!app) return
  try {
    const page = await app.firstWindow({ timeout: 15000 })
    page.setDefaultTimeout(5000)
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.reload() // so errors from the first render are caught too
    const id = (t) => page.getByTestId(t)
    const state = () => page.evaluate(() => window.tracker.getState())
    const status = async (d) => (await state()).blocks.find((b) => b.date === d)?.status ?? 'planned'
    const cell = (d, attr) => id(`cell-${d}`).getAttribute(`data-${attr}`)
    await id('nav-today').waitFor()
    await fn({ page, id, state, status, cell })
  } catch (e) {
    await check(`${label}: ran to the end`, () => { throw e })
  } finally {
    await app.close().catch(() => app.process().kill('SIGKILL'))
  }
  await check(`${label}: no renderer console errors`, () => assert.deepEqual(errors, []))
}

const fillTopic = async (loc) => {
  if (await loc.evaluate((e) => e.tagName === 'SELECT')) await loc.selectOption({ index: 1 })
  else await loc.fill('Arrays')
}
const main = tempDir()

try {
  await withApp('main', main, MID_BLOCK, async ({ page, id, state, status, cell }) => {
    await check('renderer is isolated', async () => {
      assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
      assert.equal(await page.evaluate(() => typeof window.process), 'undefined')
      assert.deepEqual(await page.evaluate(() => Object.keys(window.tracker).sort()),
        ['addProblem', 'deleteProblem', 'getState', 'setBlock', 'setTick'])
    })
    await check('shows the current block and its topics', async () => {
      await id('now-title').waitFor()
      assert.match(await id('now-title').innerText(), /LeetCode/i)
      const body = await page.locator('body').innerText()
      for (const t of plan.periods[0].algorithms) assert.ok(body.includes(t), `topic "${t}" is not shown`)
    })
    await check('invalid writes are rejected through the bridge', async () => {
      const msg = await page.evaluate(() => window.tracker.setBlock('2027-01-22', 'done').then(() => null, (e) => e.message))
      assert.ok(msg, 'setBlock on a Friday resolved')
      assert.equal((await state()).blocks.length, 0)
    })
    await check('Start marks the block started', async () => {
      await id('btn-start').click()
      await until(() => status(WED), 'started')
    })
    await check('Done marks it done, and the activity cell is level 3', async () => {
      await id('btn-done').click()
      await until(() => status(WED), 'done')
      await id('nav-progress').click()
      await id('toggle-activity').click()
      await until(() => cell(WED, 'level'), '3')
    })
    await check('the grid has 238 cells, with Fridays free', async () => {
      assert.equal(await id('grid').locator('[data-testid^="cell-"]').count(), 238)
      assert.equal(await cell('2027-01-22', 'mark'), 'free')
      assert.equal(await cell('2027-01-21', 'mark'), 'future')
    })
    await check('adding problems changes the LeetCode grid', async () => {
      await id('nav-progress').click()
      await id('toggle-leetcode').click()
      await until(() => cell(WED, 'level'), '0')
      for (const [n, name] of ['Two Sum', 'Valid Anagram'].entries()) {
        await id('nav-leetcode').click()
        await id('problem-name').fill(name)
        await fillTopic(id('problem-topic'))
        await id('problem-add').click()
        await until(async () => (await state()).problems.length, n + 1)
        await id('nav-progress').click()
        await id('toggle-leetcode').click()
        await until(() => cell(WED, 'level'), String(n + 1))
      }
      assert.ok((await state()).problems.every((p) => p.date === WED), 'problems are dated by the fake clock')
    })
    await check('the plan tree lists all 8 periods', async () => {
      await id('nav-today').click()
      const text = await id('plan-tree').innerText()
      for (const p of plan.periods) assert.ok(text.includes(p.label), `"${p.label}" is not in the plan tree`)
    })
    await check('the companies page has all 13, with timeline tables', async () => {
      await id('nav-companies').click()
      assert.equal(plan.companies.length, 13)
      for (const c of plan.companies) {
        const card = id(`company-${c.name}`)
        await card.waitFor()
        const table = card.locator('table').first()
        assert.ok(await table.count(), `${c.name} has no table`)
        const text = await table.textContent()
        for (const r of c.timeline) assert.ok(text.includes(r.what), `${c.name}: "${r.what}" is not in its table`)
      }
    })
  })

  await withApp('restart', main, MID_BLOCK, async ({ id, state, cell }) => {
    await check('state survives a restart', async () => {
      const s = await state()
      assert.deepEqual(s.blocks.map((b) => [b.date, b.status, b.minutesDone]), [[WED, 'done', 150]])
      assert.deepEqual(s.problems.map((p) => p.name).sort(), ['Two Sum', 'Valid Anagram'])
      await id('nav-progress').click()
      await id('toggle-activity').click()
      await until(() => cell(WED, 'level'), '3')
      assert.ok(readdirSync(main).length, 'nothing was written to STUDY_TRACKER_DATA')
    })
  })

  await withApp('day off', tempDir(), '2027-01-21T18:00:00-06:00', async ({ page, id, state, status, cell }) => {
    await check('a day off is marked off in the grid', async () => {
      await id('btn-off').click()
      await page.keyboard.type('sad day') // the optional reason; S, A and D must not fire here either
      await page.keyboard.press('Enter')
      await until(() => status('2027-01-21'), 'off')
      assert.equal((await state()).blocks[0].reason, 'sad day')
      await id('nav-progress').click()
      await id('toggle-activity').click()
      await until(() => cell('2027-01-21', 'mark'), 'off')
      assert.equal(await cell('2027-01-21', 'level'), '0')
    })
  })

  await withApp('partly', tempDir(), MID_BLOCK, async ({ page, id, state, status, cell }) => {
    await check('partly done saves the minutes', async () => {
      await id('btn-partly').click()
      await page.keyboard.type('75')
      await page.keyboard.press('Enter')
      await until(() => status(WED), 'partial')
      assert.equal((await state()).blocks[0].minutesDone, 75)
      await id('nav-progress').click()
      await id('toggle-activity').click()
      await until(() => cell(WED, 'level'), '2')
    })
  })

  await withApp('shortcuts', tempDir(), MID_BLOCK, async ({ page, id, state, status }) => {
    await check("shortcuts don't fire while typing", async () => {
      await id('nav-leetcode').click()
      await id('problem-name').click()
      await page.keyboard.type('sdaSDA')
      assert.equal(await id('problem-name').inputValue(), 'sdaSDA')
      await page.waitForTimeout(500)
      assert.equal(await status(WED), 'planned')
      assert.equal((await state()).problems.length, 0)
    })
    await check('S starts and D finishes', async () => {
      await page.reload()
      await id('nav-today').click()
      await id('now-title').waitFor()
      await page.keyboard.press('s')
      await until(() => status(WED), 'started')
      // The save lands before the re-render, and Done is disabled until then.
      await id('btn-start').waitFor({ state: 'detached' })
      await until(() => id('btn-done').isEnabled(), true)
      await page.keyboard.press('d')
      await until(() => status(WED), 'done')
    })
    await check('A opens the add-problem form', async () => {
      await id('nav-today').click()
      await page.evaluate(() => document.activeElement?.blur())
      await page.keyboard.press('a')
      await until(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'problem-name')
    })
  })

  await withApp('friday', tempDir(), '2027-01-22T12:00:00-06:00', async ({ id }) => {
    await check('Friday says free', async () => {
      await id('nav-today').click()
      assert.match(await id('now-title').innerText(), /\bfree\b/i)
    })
  })
} finally {
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 3 })
}
console.log(`\n${passed} passed, ${failures.length} failed`)
process.exitCode = failures.length ? 1 : 0
