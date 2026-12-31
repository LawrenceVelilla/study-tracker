// Run after `npm run build`: node tests/e2e.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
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

/** Stands in for Gemini: checks the key, records each question, waits, then streams the reply in uneven pieces. */
const REPLY = 'Sliding window first. Then log two problems before 9:30.'
const KEY = 'test-key-that-is-long-enough'
/** Stands in for all three providers, each with its own address, key header and stream format. */
async function fakeProviders() {
  const requests = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const [provider, key] = req.url.startsWith('/v1beta/models/gemini') ? ['gemini', req.headers['x-goog-api-key']]
      : req.url === '/v1/responses' ? ['openai', req.headers.authorization?.replace('Bearer ', '')]
      : req.url === '/v1/messages' && req.headers['anthropic-version'] ? ['anthropic', req.headers['x-api-key']] : []
    if (key !== KEY) {
      res.writeHead(provider === 'gemini' ? 400 : 401, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ error: { message: 'Bad key.', details: [{ reason: 'API_KEY_INVALID' }] } }))
    }
    requests.push({ provider, body: JSON.parse(body) })
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const send = (data) => res.write(`event: x\r\ndata: ${JSON.stringify(data)}\r\n\r\n`)
    const part = (text, more) => ({ candidates: [{ content: { role: 'model', parts: [{ text, ...more }] } }] })
    const usage = { input_tokens: 1, output_tokens: 1 }
    const response = { id: 'r', created_at: 1, model: 'm', usage }
    const [first, piece, last] = {
      gemini: [[part('private thinking', { thought: true })], (t) => part(t), [{ candidates: [{ finishReason: 'STOP' }] }]],
      openai: [[{ type: 'response.created', response }, { type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: 'i' } }],
        (delta) => ({ type: 'response.output_text.delta', item_id: 'i', delta }),
        [{ type: 'response.output_item.done', output_index: 0, item: { type: 'message', id: 'i' } }, { type: 'response.completed', response }]],
      anthropic: [[
        { type: 'message_start', message: { id: 'm', model: 'm', role: 'assistant', content: [], stop_reason: null, usage } },
        { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'private thinking' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
      ], (text) => ({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text } }),
      [{ type: 'content_block_stop', index: 1 }, { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage }, { type: 'message_stop' }]],
    }[provider]
    await wait(700)
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    first.forEach(send)
    if (body.includes('Cut this off')) { send(piece('Half an ')); return res.end() }
    for (const text of REPLY.match(/.{1,9}/g)) { send(piece(text)); await wait(60) }
    last.forEach(send)
    res.end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return { requests, env: { STUDY_TRACKER_AI_URL: `http://127.0.0.1:${server.address().port}` }, close: () => server.close() }
}

async function withApp(label, data, now, fn, extraEnv = {}) {
  const env = { ...process.env, STUDY_TRACKER_DATA: data, STUDY_TRACKER_NOW: now, STUDY_TRACKER_KEYS: join(data, '.env'), ...extraEnv } // never the real keys
  delete env.ELECTRON_RUN_AS_NODE
  let app
  const errors = []
  await check(`${label}: launches`, async () => {
    // Chromium's own files go to a second temp folder, never the real userData.
    app = await _electron.launch({ executablePath, args: [root, `--user-data-dir=${tempDir()}`, '--use-mock-keychain'], env, timeout: 30000 })
  })
  if (!app) return
  try {
    const page = await app.firstWindow({ timeout: 15000 })
    page.setDefaultTimeout(5000)
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.waitForLoadState() // reloading during the first load aborts it
    await page.reload() // so errors from the first render are caught too
    const id = (t) => page.getByTestId(t)
    const state = () => page.evaluate(() => window.tracker.getState())
    const status = async (d) => (await state()).blocks.find((b) => b.date === d)?.status ?? 'planned'
    const cell = (d, attr) => id(`cell-${d}`).getAttribute(`data-${attr}`)
    await id('nav-home').waitFor()
    await fn({ app, page, id, state, status, cell })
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
        ['addProblem', 'addVideo', 'ask', 'deleteProblem', 'deleteVideo', 'getState', 'openKeys', 'setBlock', 'setTick'])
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
      await id('nav-home').click()
      await id('toggle-activity').click()
      await until(() => cell(WED, 'level'), '3')
    })
    await check('the grid has 238 cells, with Fridays free', async () => {
      assert.equal(await id('grid').locator('[data-testid^="cell-"]').count(), 238)
      assert.equal(await cell('2027-01-22', 'mark'), 'free')
      assert.equal(await cell('2027-01-21', 'mark'), 'future')
    })
    await check('adding problems changes the LeetCode grid', async () => {
      await id('nav-home').click()
      await id('toggle-leetcode').click()
      await until(() => cell(WED, 'level'), '0')
      for (const [n, name] of ['Two Sum', 'Valid Anagram'].entries()) {
        await id('nav-leetcode').click()
        await id('problem-name').fill(name)
        await fillTopic(id('problem-topic'))
        await id('problem-add').click()
        await until(async () => (await state()).problems.length, n + 1)
        await id('nav-home').click()
        await id('toggle-leetcode').click()
        await until(() => cell(WED, 'level'), String(n + 1))
      }
      assert.ok((await state()).problems.every((p) => p.date === WED), 'problems are dated by the fake clock')
    })
    await check('the plan tree lists all 8 periods', async () => {
      await id('nav-home').click()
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
      await id('nav-home').click()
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
      await id('nav-home').click()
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
      await id('nav-home').click()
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
      await id('nav-home').click()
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
      await id('nav-home').click()
      await page.evaluate(() => document.activeElement?.blur())
      await page.keyboard.press('a')
      await until(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'problem-name')
    })
  })

  await withApp('friday', tempDir(), '2027-01-22T12:00:00-06:00', async ({ id }) => {
    await check("the helper types the welcome and today's agenda, and its bubble grows", async () => {
      const height = async () => (await id('bubble').boundingBox()).height
      const before = await height()
      await until(() => id('helper-agenda').getAttribute('data-typing'), 'false')
      assert.match(await id('helper-agenda').innerText(), /^Hey Lawrence, welcome back\. .*\nYou're free today\.\nNext up: Sat, Jan 23 at 10:30 AM/)
      await until(async () => (await height()) > before, true, 'the bubble did not grow')
      await id('nav-leetcode').click()
      await id('nav-home').click()
      assert.equal(await id('helper-agenda').getAttribute('data-typing'), 'false', 'it typed the welcome again')
    })
    await check('a free day has no Today card', async () => {
      await id('nav-home').click()
      await id('plan-tree').waitFor()
      assert.equal(await id('now-title').count(), 0)
    })
  })

  const videoData = tempDir()
  await withApp('videos', videoData, MID_BLOCK, async ({ app, page, id, state }) => {
    const source = join(tempDir(), 'me solving.webm')
    // A real two-second recording, made by the browser itself.
    const recorded = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180
      const draw = canvas.getContext('2d'); let n = 0
      const timer = setInterval(() => { draw.fillStyle = `hsl(${n++ * 9} 60% 60%)`; draw.fillRect(0, 0, 320, 180) }, 40)
      const recorder = new MediaRecorder(canvas.captureStream(25)); const parts = []
      recorder.ondataavailable = (e) => parts.push(e.data)
      recorder.start(); await new Promise((r) => setTimeout(r, 2000))
      await new Promise((r) => { recorder.onstop = r; recorder.stop() }); clearInterval(timer)
      return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
    })
    writeFileSync(source, Buffer.from(recorded))
    await check('a video is added with its title, description and tags, and plays', async () => {
      await id('nav-progress').click()
      await id('video-file').setInputFiles(source)
      await id('video-title').fill('LeetCode 3')
      await id('video-description').fill('Talked through the window')
      await id('video-tags').fill('sliding window, redo')
      await id('video-add').click()
      await id('video-1').waitFor()
      const [video] = (await state()).videos
      assert.deepEqual([video.title, video.description, video.tags, video.date], ['LeetCode 3', 'Talked through the window', ['sliding window', 'redo'], WED])
      assert.deepEqual(readFileSync(join(videoData, 'videos', video.file)), readFileSync(source))
      const player = id('video-1').locator('video')
      await player.evaluate((v) => { v.muted = true; return v.play() })
      await until(() => player.evaluate((v) => v.currentTime > 0.2 && v.videoWidth === 320), true, 'it did not play')
    })
    await check('the player can jump to any point, and only reaches the videos folder', async () => {
      const get = (path, range) => app.evaluate(async ({ net }, [p, r]) => {
        const res = await net.fetch(`practice://video/${p}`, r ? { headers: { range: r } } : {})
        return [res.status, res.headers.get('content-range'), (await res.arrayBuffer()).byteLength]
      }, [path, range])
      const { file } = (await state()).videos[0]
      assert.deepEqual(await get(file, 'bytes=100-199'), [206, `bytes 100-199/${recorded.length}`, 100])
      assert.equal((await get('..%2Fstudy-tracker.db'))[0], 404)
      assert.equal((await get('study-tracker.db'))[0], 404)
    })
    await check('a file that is not a video is refused, leaving nothing behind', async () => {
      const notes = join(tempDir(), 'notes.txt'); writeFileSync(notes, 'hi')
      await id('video-file').setInputFiles(notes)
      await id('video-title').fill('Notes')
      await id('video-add').click()
      await page.getByRole('alert').waitFor()
      assert.equal(readdirSync(join(videoData, 'videos')).length, 1)
    })
    await check('deleting sends the copy to the Trash and keeps the original', async () => {
      // Stand-in for the Trash, so test files never land in the real one.
      await app.evaluate(({ shell }) => { shell.trashItem = async (p) => process.getBuiltinModule('fs').unlinkSync(p) })
      await id('video-1').getByRole('button', { name: /Trash/ }).click()
      await until(async () => (await state()).videos.length, 0)
      assert.equal(readdirSync(join(videoData, 'videos')).length, 0)
      assert.ok(readFileSync(source).length)
    })
  })

  const ai = await fakeProviders()
  try {
    const data = tempDir()
    await withApp('helper', data, MID_BLOCK, async ({ app, page, id, state, status }) => {
      const keyFile = join(data, '.env')
      const saveKeys = async (text) => { writeFileSync(keyFile, text); await page.evaluate(() => window.dispatchEvent(new Event('focus'))) }
      const ask = async (question) => { await id('helper-input').fill(question); await page.keyboard.press('Enter') }
      await check('Open key file makes a private file with a line for each provider, and never overwrites it', async () => {
        assert.equal(await id('helper-input').count(), 0)
        // Stand-in for the text editor, so the test doesn't open one.
        await app.evaluate(() => {
          process.getBuiltinModule('child_process').execFile = (...args) => { globalThis.opened = args.slice(0, 2) }
          process.getBuiltinModule('module').syncBuiltinESMExports()
        })
        await id('helper-keys').click()
        await until(() => app.evaluate(() => globalThis.opened?.flat().join(' ')), `open -t ${keyFile}`)
        assert.match(readFileSync(keyFile, 'utf8'), /^GEMINI_API_KEY=\nOPENAI_API_KEY=\nANTHROPIC_API_KEY=$/m)
        assert.equal(statSync(keyFile).mode & 0o777, 0o600)
        assert.ok((await state()).helperModels.every((m) => !m.ready))
        writeFileSync(keyFile, '# mine')
        await id('helper-keys').click()
        assert.equal(readFileSync(keyFile, 'utf8'), '# mine')
      })
      await check('a key works without a restart, and only its provider can be chosen', async () => {
        await saveKeys('GEMINI_API_KEY=wrong')
        await id('helper-input').waitFor()
        const [a, b] = [await id('helper-input').boundingBox(), await id('helper-ask').boundingBox()]
        assert.ok(Math.abs(a.width / (a.width + b.width) - 0.9) < 0.01 && a.y === b.y, `the input is ${a.width} wide, its button ${b.width}`)
        assert.ok((await id('helper-model').boundingBox()).y >= a.y + a.height)
        assert.deepEqual(await id('helper-model').locator('option:enabled').evaluateAll((o) => o.map((x) => x.value.split('-')[0])), ['gemini', 'gemini'])
      })
      await check('a wrong key says which line to fix', async () => {
        await ask('Hello')
        await page.getByRole('alert').waitFor()
        assert.match(await page.getByRole('alert').innerText(), /Gemini didn't accept the key. Check GEMINI_API_KEY/)
        await saveKeys(`GEMINI_API_KEY=${KEY}\nOPENAI_API_KEY="${KEY}"\nANTHROPIC_API_KEY=${KEY}\n`)
        await until(async () => (await state()).helperModels.every((m) => m.ready), true)
        assert.ok(!JSON.stringify(await state()).includes(KEY), 'a key reached the window')
      })
      await check('the helper thinks, then types its answer', async () => {
        await page.evaluate((d) => window.tracker.setBlock(d, 'off', { reason: 'private reason' }), '2027-01-19')
        await ask('What should I focus on today?')
        await id('helper-dots').waitFor()
        await id('helper-reply').waitFor()
        assert.ok((await id('helper-reply').innerText()).length < REPLY.length, 'the whole answer appeared at once')
        await until(() => id('helper-reply').innerText(), REPLY)
      })
      await check('the provider gets the plan and today, but no calendar IDs or day-off reasons', async () => {
        const sent = JSON.stringify(ai.requests[0])
        assert.match(sent, /2027-01-20 Wed \(today\)/)
        assert.ok(!sent.includes(plan.schedule[0].seriesId) && !sent.includes('private reason'))
      })
      await check('an answer survives switching screens, and the conversation carries over to other providers', async () => {
        await id('nav-leetcode').click()
        await id('nav-home').click()
        assert.equal(await id('helper-reply').innerText(), REPLY)
        const plain = (content) => (typeof content === 'string' ? content : content[0].text)
        const texts = {
          openai: (b) => b.input.filter((c) => c.role === 'user' || c.role === 'assistant').map((c) => [c.role, plain(c.content)]),
          anthropic: (b) => b.messages.map((c) => [c.role, plain(c.content)]),
        }
        const expected = [['user', 'What should I focus on today?'], ['assistant', REPLY]]
        for (const [provider, model] of [['openai', 'gpt-6-luna'], ['anthropic', 'claude-haiku-5-5']]) {
          await until(() => id('helper-model').isEnabled(), true)
          await id('helper-model').selectOption(model)
          await ask(`And with ${provider}?`)
          await until(async () => (await id('helper-reply').count()) && id('helper-reply').innerText(), REPLY)
          const sent = ai.requests.at(-1)
          assert.deepEqual([sent.provider, sent.body.model], [provider, model])
          assert.equal(sent.body.store, provider === 'openai' ? false : undefined)
          expected.push(['user', `And with ${provider}?`])
          assert.deepEqual(texts[provider](sent.body), expected)
          expected.push(['assistant', REPLY])
        }
      })
      await check('Back to agenda returns to the agenda, and Start works while an answer shows', async () => {
        await id('helper-back').waitFor()
        await id('btn-start').click()
        await until(() => status(WED), 'started')
        await id('helper-back').click()
        assert.match(await id('helper-agenda').innerText(), /^Hey Lawrence, welcome back/)
      })
    }, ai.env)
    await withApp('helper restart', data, MID_BLOCK, async ({ page, id }) => {
      await check('the chosen model is remembered after a restart, and a cut-off answer says so', async () => {
        assert.equal(await id('helper-model').inputValue(), 'claude-haiku-5-5')
        await id('helper-input').fill('Cut this off')
        await page.keyboard.press('Enter')
        await page.getByRole('alert').waitFor()
        assert.match(await id('bubble').innerText(), /cut off/)
        for (const model of ['gemini-3.5-flash-lite', 'gpt-6-luna']) {
          await id('helper-back').click()
          await id('helper-model').selectOption(model)
          await id('helper-input').fill('Cut this off')
          await page.keyboard.press('Enter')
          await page.getByRole('alert').waitFor()
          assert.match(await id('bubble').innerText(), /cut off/, model)
        }
      })
    }, ai.env)
  } finally { ai.close() }
} finally {
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 3 })
}
console.log(`\n${passed} passed, ${failures.length} failed`)
process.exitCode = failures.length ? 1 : 0
