import { expect, mock, test } from 'claude-code/testing'

// The snow above the prompt: on by default, behind the text, repainted in place, remembered when off.

const PRES = { isFullscreen: false, columns: 100 } as any
const ORIGIN = { kind: 'composer' } as any

const store: Record<string, unknown> = {} // $.store, kept across sessions (each test starts from `saved`)
let opened: any[] = []
let registered: any = null

function engine(on: any, saved: Record<string, unknown> = {}, placed = true, steps: Array<Array<any>> = []) {
  for (const k of Object.keys(store)) delete store[k]
  Object.assign(store, saved)
  opened = []
  registered = null
  on('store.get', (_: any, e: any) => ({ value: store[e.key] }))
  on('store.set', (_: any, e: any) => {
    store[e.key] = e.value
    return { value: undefined }
  })
  const clock = mock.clock(on, { now: 1_000_000 })
  on('command.register', (_: any, e: any) => {
    registered = e
    return { value: { command: e.name } }
  })
  on('ui.open', (_: any, e: any) => {
    opened.push(e)
    return { value: placed ? { isPlaced: true } : { isPlaced: false, reason: 'no-surface' } }
  })
  on('ui.close', () => ({ value: undefined }))
  // the engine moving the ring; `plugin: '*'`, as the elements are the mod's (a hook naming no plugin hears its own)
  on('ui.focus', { plugin: '*' }, () => ({}))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('prompt.submit', (_: any, e: any) => e)
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } }))
  on('agent.list', () => ({ value: [{ id: 'a1', description: 'Check the login flow', type: 'code-reviewer', status: 'running' }] }))
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>ENGINE</Text>
  })
  let n = 0
  on('turn.step', async function* (_: any, e: any) {
    for (const c of steps[n++] ?? []) {
      if (c === 'HANG') await clock.sleep(100_000_000) // the model is still writing for the rest of the test
      yield c
    }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
  })
  return clock
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
const run = ($: any, args: string) => $.command.run({ command: 'live-typing', args, origin: ORIGIN, presentation: PRES })


import { newSnow, snowCells, stepSnow } from './snow.js'

const LAYER = { plugin: 'live-typing', surface: 'terminal', component: 'Underlay', requestId: 'site:underlay', props: { columns: 100, rows: 40, isWorking: false, view: {} } }
const BAND = {
  plugin: 'live-typing', surface: 'terminal', component: 'AbovePrompt', requestId: 'abovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} },
}
const falls = async ($: any, site: any = LAYER) => {
  const ui = await $.ui.mount(site)
  const is = !!(await ui.find({ type: 'Raster' } as any))
  await ui.unmount()
  return is
}

test('it falls by default, behind the whole window, and leaves the band above the prompt alone', async ($, on) => {
  engine(on)
  await start($)
  expect(await falls($)).toBe(true)
  expect(await falls($, BAND)).toBe(false)
})

test('/live-typing snow off stops it and is remembered; on brings it back; a wrong word changes nothing', async ($, on) => {
  engine(on)
  await start($)
  expect((await run($, 'snow off')).text).toBe('Snow: off.')
  expect([await falls($), store.snow]).toEqual([false, false])
  expect((await run($, 'snow maybe')).text).toMatch(/Unknown option/)
  expect(store.snow).toBe(false)
  expect((await run($, 'snow on')).text).toBe('Snow: on.')
  expect([await falls($), store.snow]).toEqual([true, true])
})

test('turned off in an earlier session, it stays off', async ($, on) => {
  engine(on, { snow: false })
  await start($)
  expect(await falls($)).toBe(false)
})

test('its timer repaints cells in place and stops once they are off the screen', async ($, on) => {
  const clock = engine(on)
  let paints = 0
  let isShown = true
  on('ui.blit', (_: any, e: any) => {
    paints += 1
    expect([e.requestId, e.key]).toEqual(['site:underlay', 'snow'])
    return { value: isShown ? {} : { deny: 'not mounted' } }
  })
  await start($)
  const ui = await $.ui.mount(LAYER as any)
  await clock.advance(1000)
  expect(paints).toBe(4)
  isShown = false
  await clock.advance(2000)
  expect(paints).toBe(5)
  await ui.unmount()
})

test('every picture has the size of the window, with no flake outside it', () => {
  let n = 7
  const random = () => (n = (n * 16807) % 2147483647) / 2147483647
  const s = newSnow(60, 20, random)
  for (let i = 0; i < 500; i++) {
    stepSnow(s)
    expect(s.flakes.every((f) => f.x >= 0 && f.x < 60 && f.y >= 0 && f.y < 20)).toBe(true)
  }
  expect(snowCells(s).length).toBe(60 * 20 * 16) // 12 bytes a cell, in base64
})
