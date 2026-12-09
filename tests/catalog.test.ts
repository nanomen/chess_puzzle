import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { Chess } from 'chess.js'
type Row = {
  id: string
  fen: string
  moves: string
  theme: string
  source: string
  url: string
}
const dir = new URL('../public/catalog/', import.meta.url)
const puzzles: Row[] = readdirSync(dir).flatMap((f) =>
  JSON.parse(readFileSync(new URL(f, dir), 'utf8')),
)
test('every published puzzle has a unique ID and initial position', () => {
  assert.equal(new Set(puzzles.map((p) => p.id)).size, puzzles.length)
  assert.equal(
    new Set(puzzles.map((p) => p.fen.split(' ').slice(0, 4).join(' '))).size,
    puzzles.length,
  )
})
test('every solution is legal and every advertised mate finishes on time', () => {
  for (const p of puzzles) {
    const c = new Chess(p.fen),
      moves = p.moves.split(' ')
    assert.equal(moves.length % 2, 1, p.id)
    for (const move of moves) assert.ok(c.move(move), p.id + ' ' + move)
    if (p.theme.startsWith('mateIn')) {
      assert.ok(c.isCheckmate(), p.id)
      assert.equal(moves.length, Number(p.theme.slice(6)) * 2 - 1, p.id)
    }
  }
})
test('featured puzzle originates from the catalog and both colors have tasks', () => {
  const featured = JSON.parse(
    readFileSync(new URL('../src/data/first.json', import.meta.url), 'utf8'),
  )
  assert.deepEqual(
    puzzles.find((p) => p.id === featured.id),
    featured,
  )
  assert.ok(puzzles.some((p) => p.fen.split(' ')[1] === 'b'))
  for (const source of ['book', 'event', 'lichess'])
    assert.ok(
      puzzles.some((p) => p.source === source && p.url.startsWith('https://')),
    )
})
