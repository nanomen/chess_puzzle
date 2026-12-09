import { Chess, SQUARES } from 'chess.js'
import type { Square, Color, PieceSymbol } from 'chess.js'
const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]
const edges = SQUARES.filter((s) => 'ah'.includes(s[0]) || '18'.includes(s[1]))
const distance = (a: Square, b: Square) =>
  Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(+a[1] - +b[1]))
self.onmessage = (e) => {
  const used = new Set<string>(e.data)
  for (let attempt = 0; attempt < 20000; attempt++) {
    const c = new Chess()
    c.clear()
    const side: Color = Math.random() < 0.5 ? 'w' : 'b',
      enemy = side === 'w' ? 'b' : 'w'
    const king = pick(edges),
      attacker = pick(
        SQUARES.filter(
          (s) => distance(king, s) === 2 || distance(king, s) === 3,
        ),
      )
    c.put({ type: 'k', color: enemy }, king)
    c.put({ type: 'k', color: side }, attacker)
    const pieces: PieceSymbol[] = [pick(['r', 'q']), pick(['r', 'b', 'n', 'p'])]
    for (const type of pieces) {
      const sq = pick(
        SQUARES.filter(
          (s) =>
            !c.get(s) &&
            distance(king, s) <= 5 &&
            (type !== 'p' || !'18'.includes(s[1])),
        ),
      )
      c.put({ type, color: side }, sq)
    }
    if (Math.random() < 0.65) {
      const sq = pick(SQUARES.filter((s) => !c.get(s) && !'18'.includes(s[1])))
      c.put({ type: 'p', color: enemy }, sq)
    }
    if (c.isAttacked(king, side) || c.isAttacked(attacker, enemy)) continue
    const fen = c.fen().replace(/ [wb] /, ' ' + side + ' ')
    c.load(fen)
    const winning = c
      .moves({ verbose: true })
      .filter((m) => m.san.endsWith('#'))
    if (winning.length !== 1) continue
    const id = 'G' + fen.split(' ').slice(0, 2).join('')
    if (used.has(id)) continue
    self.postMessage({
      id,
      fen,
      moves: winning[0].lan,
      rating: 0,
      theme: 'mateIn1',
      source: 'generated',
      label: 'Генератор Гамбита',
      url: '',
      detail: 'Уникальная позиция с единственным матующим ходом',
    })
    return
  }
  self.postMessage({
    error: 'Не удалось собрать новую позицию. Попробуйте ещё раз.',
  })
}
