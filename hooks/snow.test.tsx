import { expect, mock, test } from 'claude-code/testing'

// The snow above the prompt: on by default, only where there is room and nothing types, cheap, remembered when off.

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


import { newSnow, SNOW_ROWS, snowCells, stepSnow } from './snow.js'

const BAND = (more: Record<string, unknown> = {}, surface = 'terminal') => ({
  plugin: 'live-typing', surface, component: 'AbovePrompt', requestId: 'abovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {}, ...more },
})
const falls = async ($: any, more = {}, surface = 'terminal') => {
  const ui = await $.ui.mount(BAND(more, surface) as any)
  const is = surface === 'terminal' && !!(await ui.find({ type: 'Raster' } as any))
  await ui.unmount()
  return is
}

test('it falls by default, on the terminal only, and not without room or during a survey', async ($, on) => {
  engine(on)
  await start($)
  expect(await falls($)).toBe(true)
  expect(await falls($, { maxRows: 6 })).toBe(false)
  expect(await falls($, { bodyColumns: 20 })).toBe(false)
  expect(await falls($, { hasSurvey: true })).toBe(false)
  expect(await falls($, {}, 'desktop')).toBe(false)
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
    expect([e.requestId, e.key]).toEqual(['abovePrompt', 'snow'])
    return { value: isShown ? {} : { deny: 'not mounted' } }
  })
  await start($)
  const ui = await $.ui.mount(BAND() as any)
  await clock.advance(1000)
  expect(paints).toBe(5)
  isShown = false
  await clock.advance(2000)
  expect(paints).toBe(6)
  await ui.unmount()
})

test('every picture has the right size, and the drift never buries the strip', () => {
  let n = 7
  const random = () => (n = (n * 16807) % 2147483647) / 2147483647
  const s = newSnow(60, random)
  for (let i = 0; i < 3000; i++) stepSnow(s)
  expect(snowCells(s).length).toBe(60 * SNOW_ROWS * 16) // 12 bytes a cell, in base64
  expect(Math.max(...s.pile) <= 3).toBe(true)
  expect(s.pile.filter((p) => p >= 1).length > 0).toBe(true)
  expect(s.flakes.every((f) => f.x >= 0 && f.x < 60 && f.y < SNOW_ROWS)).toBe(true)
})
