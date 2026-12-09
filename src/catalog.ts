import { difficulty, mateCount, type Filter, type Puzzle } from './model'
const cache = new Map<string, Promise<Puzzle[]>>()
const packs = Array.from({ length: 16 }, (_, i) => 'pack-' + i)
function loadPack(name: string) {
  let request = cache.get(name)
  if (!request) {
    request = fetch(import.meta.env.BASE_URL + 'catalog/' + name + '.json')
      .then(async (response) => {
        if (!response.ok) throw Error('catalog')
        return (await response.json()) as Puzzle[]
      })
      .catch((error) => {
        cache.delete(name)
        throw error
      })
    cache.set(name, request)
  }
  return request
}
async function catalog(source: string) {
  const names =
    source === 'all'
      ? [...packs, 'classics']
      : source === 'lichess'
        ? packs
        : ['classics']
  return (await Promise.all(names.map(loadPack))).flat()
}
export function matches(p: Puzzle, f: Filter) {
  return (
    (f.source === 'all' || f.source === 'saved' || p.source === f.source) &&
    (f.theme === 'all' ||
      (f.theme === 'mate'
        ? mateCount(p) > 0
        : f.theme === 'tactic'
          ? mateCount(p) === 0
          : p.theme === f.theme)) &&
    (f.level === 'all' || difficulty(p) === f.level)
  )
}
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]
export async function draw(
  f: Filter,
  seen: string[],
  current: string,
  saved: Puzzle[],
) {
  const mixGenerated =
    f.source === 'all' &&
    ['all', 'mate', 'mateIn1'].includes(f.theme) &&
    ['all', 'easy'].includes(f.level) &&
    seen.length > 0 &&
    seen.length % 12 === 0
  if (f.source === 'generated' || mixGenerated) {
    if (
      !['all', 'mate', 'mateIn1'].includes(f.theme) ||
      !['all', 'easy'].includes(f.level)
    )
      throw Error('Для генератора выберите мат в один ход и лёгкую сложность.')
    const p = await generate(seen)
    return { p, seen: [...seen, p.id] }
  }
  const lib = f.source === 'saved' ? saved : await catalog(f.source)
  const pool = lib.filter((p) => matches(p, f))
  if (!pool.length)
    throw Error(
      f.source === 'saved'
        ? 'В избранном нет подходящих задач. Добавьте задачу закладкой или измените фильтр.'
        : 'В этой подборке нет задач. Измените фильтр.',
    )
  let used = new Set(seen)
  let fresh = pool.filter((p) => !used.has(p.id) && p.id !== current)
  if (!fresh.length) {
    for (const p of pool) used.delete(p.id)
    fresh = pool.filter((p) => p.id !== current)
    if (!fresh.length) fresh = pool
  }
  if (f.source === 'all') {
    const mode = pick(['lichess', 'lichess', 'lichess', 'event', 'book'])
    const source = fresh.filter((p) => p.source === mode)
    if (source.length) fresh = source
  }
  const p = pick(fresh)
  used.add(p.id)
  return { p, seen: [...used] }
}
function generate(seen: string[]): Promise<Puzzle> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./generator.worker.ts', import.meta.url), {
      type: 'module',
    })
    w.onmessage = (e) => {
      w.terminate()
      if (e.data.error) reject(Error(e.data.error))
      else resolve(e.data)
    }
    w.onerror = () => {
      w.terminate()
      reject(Error('Не удалось создать позицию. Попробуйте ещё раз.'))
    }
    w.postMessage(seen.filter((x) => x.startsWith('G')))
  })
}
