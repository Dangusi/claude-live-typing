// Snow over the whole window, behind the text: Claude Code's underlay shows a cell only where the interface left a
// blank, so a flake never covers a word. The picture is repainted in place ($.ui.blit), nothing is redrawn for it.

export const SNOW_MS = 250

type Kind = 0 | 1 | 2 // far, middle, near
type Flake = { x: number; y: number; kind: Kind; sway: number }
export type Snow = { columns: number; rows: number; flakes: Flake[]; steps: number; random: () => number }

const DEFAULT = 0x01000000 // the terminal's own color
const FALL = [0.25, 0.4, 0.6] // rows a step: what is far is small, dim and slow
const SWAY = [0.15, 0.25, 0.4]
const CELLS_PER_FLAKE = 110

// A cell is [character, color, background], three little-endian 32-bit numbers: 12 bytes, so exactly 16 letters of
// base64. The four kinds of cells are written out once, and a picture is only a matter of lining them up.
function cell(char: number, color: number): string {
  let bytes = ''
  for (const n of [char, color, DEFAULT]) for (const shift of [0, 8, 16, 24]) bytes += String.fromCharCode((n >>> shift) & 255)

  return btoa(bytes)
}
const EMPTY = cell(0x20, DEFAULT)
const FLAKES = [cell(0xb7, 0x66707c), cell(0xb7, 0xa3b1c0), cell(0x2a, 0xe6eef6)] // · · *

const newFlake = (columns: number, y: number, random: () => number): Flake => {
  const r = random()

  return { x: random() * columns, y, kind: r < 0.5 ? 0 : r < 0.8 ? 1 : 2, sway: random() * Math.PI * 2 }
}

export function newSnow(columns: number, rows: number, random: () => number = Math.random): Snow {
  const count = Math.max(4, Math.round((columns * rows) / CELLS_PER_FLAKE))
  const flakes = Array.from({ length: count }, () => newFlake(columns, random() * rows, random))

  return { columns, rows, flakes, steps: 0, random }
}

export function stepSnow(s: Snow): void {
  s.steps += 1
  s.flakes = s.flakes.map((f) => {
    const y = f.y + FALL[f.kind]!
    if (y >= s.rows) return newFlake(s.columns, 0, s.random)

    return { ...f, y, x: (f.x + Math.sin(f.sway + s.steps / 6) * SWAY[f.kind]! + s.columns) % s.columns }
  })
}

/** The window as a Raster takes it: every cell, row by row, in base64. */
export function snowCells(s: Snow): string {
  const at = new Map<number, Kind>()
  for (const f of s.flakes) at.set(Math.floor(f.y) * s.columns + Math.floor(f.x), f.kind)
  let cells = ''
  let next = 0
  for (const [i, kind] of [...at].sort((a, b) => a[0] - b[0])) {
    cells += EMPTY.repeat(i - next) + FLAKES[kind]!
    next = i + 1
  }

  return cells + EMPTY.repeat(s.columns * s.rows - next)
}
