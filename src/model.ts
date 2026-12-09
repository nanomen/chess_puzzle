import { Chess } from 'chess.js'
import type { Square, Color, PieceSymbol } from 'chess.js'
import first from './data/first.json'

export type Puzzle = typeof first
export type Filter = { source: string; theme: string; level: string }
export const all: Filter = { source: 'all', theme: 'all', level: 'all' }
export const initialPuzzle = first
export const sourceNames: Record<string, string> = {
  all: 'Все источники',
  lichess: 'Партии Lichess',
  event: 'Турнирные партии',
  book: 'Шахматные книги',
  generated: 'Генератор позиций',
  saved: 'Избранное',
}
const themeNames: Record<string, string> = {
  bestMove: 'Лучший ход',
  fork: 'Вилка',
  pin: 'Связка',
  skewer: 'Сквозной удар',
  sacrifice: 'Жертва материала',
  promotion: 'Превращение пешки',
  trappedPiece: 'Ловля фигуры',
  deflection: 'Отвлечение',
  attraction: 'Завлечение',
  discoveredAttack: 'Вскрытое нападение',
  defensiveMove: 'Точная защита',
  hangingPiece: 'Выигрыш фигуры',
  intermezzo: 'Промежуточный ход',
  clearance: 'Освобождение поля',
  zugzwang: 'Цугцванг',
  doubleCheck: 'Двойной шах',
  advantage: 'Тактический удар',
  backRankMate: 'Мат по последней горизонтали',
  smotheredMate: 'Спёртый мат',
}
const mates = [
  '',
  'Мат в один ход',
  'Мат в два хода',
  'Мат в три хода',
  'Мат в четыре хода',
  'Мат в пять ходов',
  'Мат в шесть ходов',
  'Мат в семь ходов',
]
const counts = [
  '',
  'один ход',
  'два хода',
  'три хода',
  'четыре хода',
  'пять ходов',
  'шесть ходов',
  'семь ходов',
]
export const mateCount = (p: Puzzle) =>
  Number(/^mateIn([1-7])$/.exec(p.theme)?.[1] || 0)
export const title = (p: Puzzle) =>
  mates[mateCount(p)] || themeNames[p.theme] || 'Лучший ход'
export const side = (p: Puzzle): Color => p.fen.split(' ')[1] as Color
export function instruction(p: Puzzle) {
  const n = mateCount(p)
  if (n)
    return (
      'Поставьте мат ' +
      (side(p) === 'w' ? 'чёрному' : 'белому') +
      ' королю за ' +
      counts[n] +
      '.'
    )
  if (p.theme === 'bestMove') return 'Найдите сильнейший ход в этой позиции.'
  if (p.theme === 'defensiveMove')
    return 'Найдите точную защиту и удержите позицию.'
  return 'Найдите тактическое продолжение и доведите комбинацию до конца.'
}
export const difficulty = (p: Puzzle) =>
  p.rating
    ? p.rating < 1200
      ? 'easy'
      : p.rating < 1800
        ? 'medium'
        : 'hard'
    : mateCount(p) === 1
      ? 'easy'
      : mateCount(p) === 2
        ? 'medium'
        : 'unrated'
export const levels: Record<string, string> = {
  all: 'Любая сложность',
  easy: 'Лёгкая',
  medium: 'Средняя',
  hard: 'Сложная',
  unrated: 'Без рейтинга',
}
export const pieceName: Record<PieceSymbol, string> = {
  p: 'пешка',
  k: 'король',
  q: 'ферзь',
  b: 'слон',
  n: 'конь',
  r: 'ладья',
}
export function replay(fen: string, played: string[]) {
  const c = new Chess(fen)
  for (const u of played) c.move(u)
  return c
}
export function notation(fen: string, played: string[]) {
  const c = new Chess(fen)
  return played
    .map((u, i) => {
      const w = c.turn() === 'w'
      const n = c.moveNumber()
      return (w ? n + '. ' : i === 0 ? n + '… ' : '') + c.move(u).san
    })
    .join(' ')
}
export const defaultRound = (p: Puzzle = first) => ({
  p,
  played: [] as string[],
  line: p.moves.split(' '),
  status: 'active' as 'active' | 'solved' | 'revealed',
  mistakes: 0,
  hints: 0,
  hintStep: 0,
  token: crypto.randomUUID(),
})
export type Round = ReturnType<typeof defaultRound>
export const defaultGame = () => ({
  moves: [] as string[],
  color: 'w' as Color,
  level: 1,
  token: crypto.randomUUID(),
  resigned: false,
})
export type BotGame = ReturnType<typeof defaultGame>
export function gameResult(c: Chess, resigned: boolean, human: Color) {
  if (resigned) return 'Вы сдались'
  if (c.isCheckmate())
    return c.turn() === human ? 'Мат. Бот победил' : 'Мат. Вы победили!'
  if (c.isStalemate()) return 'Ничья. Пат'
  if (c.isThreefoldRepetition()) return 'Ничья. Повторение позиции'
  if (c.isInsufficientMaterial()) return 'Ничья. Недостаточно материала'
  if (c.isDrawByFiftyMoves()) return 'Ничья. Правило 50 ходов'
  return ''
}
export function read<T>(name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem('gambit.v1.' + name)
    return raw ? (JSON.parse(raw) ?? fallback) : fallback
  } catch {
    return fallback
  }
}
export function save(name: string, v: unknown) {
  try {
    localStorage.setItem('gambit.v1.' + name, JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
export function loadRound() {
  const r = read('round', defaultRound())
  try {
    if (!r.p.id || !r.line.length || !Array.isArray(r.played)) throw Error()
    replay(r.p.fen, r.line)
    replay(r.p.fen, r.played)
    return r
  } catch {
    return defaultRound()
  }
}
export function loadBot() {
  const g = read('bot', defaultGame())
  try {
    const c = new Chess()
    g.moves.forEach((m) => c.move(m))
    if (!['w', 'b'].includes(g.color) || ![0, 1, 2].includes(g.level))
      throw Error()
    return g
  } catch {
    return defaultGame()
  }
}
export function dayKey(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export type Result = {
  id: string
  date: string
  kind: 'solved' | 'revealed' | 'skipped' | 'win' | 'loss' | 'draw'
  clean: boolean
  puzzle?: string
  name: string
}
export function aggregate(records: Result[]) {
  const puzzle = records.filter((r) =>
    ['solved', 'skipped', 'revealed'].includes(r.kind),
  )
  const solved = puzzle.filter((r) => r.kind === 'solved')
  let streak = 0
  for (const r of puzzle) {
    streak = r.kind === 'solved' && r.clean ? streak + 1 : 0
  }
  return {
    solved: solved.length,
    streak,
    accuracy: puzzle.length
      ? Math.round((100 * solved.filter((r) => r.clean).length) / puzzle.length)
      : null,
  }
}
export const legalTargets = (c: Chess, s: Square | null) =>
  s ? c.moves({ square: s, verbose: true }).map((m) => m.to) : []
export const botLevels = ['Начинающий', 'Клубный', 'Эксперт']
