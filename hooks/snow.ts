// Snow above the prompt: a strip of terminal cells, repainted in place ($.ui.blit), so the window is never redrawn for it.
// Far flakes are small, dim and slow; near ones brighter and faster. What lands settles on the strip's
// last row and slowly melts away, so the drift stays low however long it snows.

export const SNOW_ROWS = 3
export const SNOW_MS = 200

type Flake = { x: number; y: number; near: boolean; sway: number }
export type Snow = { columns: number; flakes: Flake[]; pile: number[]; steps: number; random: () => number }

const DEFAULT = 0x01000000 // the terminal's own color
const FAR = 0x7f93a6
const NEAR = 0xdfe9f2
const DRIFT = 0xb9c8d6
const PILES = [0x20, 0x2581, 0x2582, 0x2583] // nothing, ▁ ▂ ▃
const MAX_PILE = PILES.length - 1

const flake = (columns: number, y: number, random: () => number): Flake => ({
  x: random() * columns,
  y,
  near: random() < 0.45,
  sway: random() * Math.PI * 2,
})

export function newSnow(columns: number, random: () => number = Math.random): Snow {
  const flakes = Array.from({ length: Math.max(3, Math.round(columns / 7)) }, () => flake(columns, random() * SNOW_ROWS, random))

  return { columns, flakes, pile: new Array<number>(columns).fill(0), steps: 0, random }
}

export function stepSnow(s: Snow): void {
  s.steps += 1
  s.flakes = s.flakes.map((f) => {
    const y = f.y + (f.near ? 0.3 : 0.14)
    const x = (f.x + Math.sin(f.sway + s.steps / 6) * (f.near ? 0.3 : 0.15) + s.columns) % s.columns
    if (y < SNOW_ROWS) return { ...f, x, y }
    // It lands: a column only grows while it is no higher than its neighbors, so drifts are gentle.
    const i = Math.floor(x)
    const beside = Math.min(s.pile[i - 1] ?? s.pile[i]!, s.pile[i + 1] ?? s.pile[i]!)
    if (s.pile[i]! <= beside + 0.5) s.pile[i] = Math.min(MAX_PILE, s.pile[i]! + 0.5)

    return flake(s.columns, 0, s.random)
  })
  const i = Math.floor(s.random() * s.columns)
  s.pile[i] = Math.max(0, s.pile[i]! - 0.25)
}

// A cell is [character, color, background], three little-endian 32-bit numbers: 12 bytes, so exactly 16 letters of
// base64. The few kinds of cells are written out once, and a picture is only a matter of lining them up.
function cell(char: number, color: number): string {
  let bytes = ''
  for (const n of [char, color, DEFAULT]) for (const shift of [0, 8, 16, 24]) bytes += String.fromCharCode((n >>> shift) & 255)

  return btoa(bytes)
}
const EMPTY_CELL = cell(0x20, DEFAULT)
const DRIFT_CELLS = PILES.map((char, i) => (i ? cell(char, DRIFT) : EMPTY_CELL))
const NEAR_CELL = cell(0x2a, NEAR) // *
const FAR_CELL = cell(0xb7, FAR) // ·

/** The strip as a Raster takes it: every cell, row by row, in base64. */
export function snowCells(s: Snow): string {
  const last = (SNOW_ROWS - 1) * s.columns
  const cells = new Array<string>(SNOW_ROWS * s.columns).fill(EMPTY_CELL)
  for (let x = 0; x < s.columns; x++) if (s.pile[x]! >= 1) cells[last + x] = DRIFT_CELLS[Math.floor(s.pile[x]!)]!
  for (const f of s.flakes) {
    const at = Math.floor(f.y) * s.columns + Math.floor(f.x)
    if (cells[at] === EMPTY_CELL) cells[at] = f.near ? NEAR_CELL : FAR_CELL // else it is behind the drift
  }

  return cells.join('')
}
