import { useEffect, useRef } from 'react'
import {
  ArrowUpRight,
  Bot,
  Check,
  CircleCheck,
  Crosshair,
  Flame,
  X,
  Target,
  BarChart3,
  Bookmark,
  ArrowRight,
  Trophy,
} from 'lucide-react'
import { aggregate, dayKey, title, type Result, type Puzzle } from './model'
export function Modal({
  label,
  close,
  children,
}: {
  label: string
  close: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    d?.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      className="modal"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current!.getBoundingClientRect()
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close()
        }
      }}
      aria-label={label}
    >
      <div className="modal-head">
        <h2>{label}</h2>
        <button className="icon-btn" aria-label="Закрыть" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Select({
  label,
  value,
  options,
  change,
}: {
  label: string
  value: string
  options: Record<string, string>
  change: (s: string) => void
}) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Today({
  results,
  total = false,
}: {
  results: Result[]
  total?: boolean
}) {
  const data = aggregate(
    total ? results : results.filter((r) => r.date === dayKey()),
  )
  return (
    <section className="panel summary">
      <div className="card-heading">
        <span>
          <BarChart3 size={17} />{' '}
          {total ? 'Результаты задач' : 'Ваша тренировка'}
        </span>
        <small>{total ? 'За всё время' : 'Сегодня'}</small>
      </div>
      <div className="metrics">
        {[
          [CircleCheck, 'Решено', data.solved, 'green'],
          [Flame, 'Серия', data.streak, 'orange'],
          [
            Crosshair,
            'Точность',
            data.accuracy === null ? '—' : data.accuracy + '%',
            'blue',
          ],
        ].map(([I, l, n, color]) => {
          const Icon = I as typeof Check
          return (
            <div className="metric" key={l as string}>
              <div>
                <Icon size={16} className={color as string} />
                <strong>{n as string | number}</strong>
              </div>
              <span>{l as string}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
export function BotPromo({ play }: { play: () => void }) {
  return (
    <button className="bot-promo" onClick={play}>
      <div className="promo-copy">
        <span className="eyebrow">
          <Bot size={14} />
          СВОБОДНАЯ ИГРА
        </span>
        <h2>Партия с ботом</h2>
        <span className="promo-link">
          К игре <ArrowRight size={15} />
        </span>
      </div>
    </button>
  )
}
export function Statistics({
  results,
  saved,
  open,
}: {
  results: Result[]
  saved: Puzzle[]
  open: (p: Puzzle) => void
}) {
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - 6 + i)
    return {
      label: d.toLocaleDateString('ru', { weekday: 'short' }),
      count: results.filter((r) => r.date === dayKey(d) && r.kind === 'solved')
        .length,
    }
  })
  const max = Math.max(1, ...week.map((d) => d.count))
  const games = results.filter((r) => ['win', 'loss', 'draw'].includes(r.kind))
  const names = {
    solved: 'Решено',
    skipped: 'Пропуск',
    revealed: 'Разбор',
    win: 'Победа',
    loss: 'Поражение',
    draw: 'Ничья',
  }
  return (
    <div className="stats-layout">
      <div className="stats-stack">
        <Today results={results} total />
        <section className="panel stat-card">
          <h2>
            <Target />
            Активность за неделю
          </h2>
          <div className="week">
            {week.map((d, i) => (
              <div key={i}>
                <strong>{d.count}</strong>
                <div className="bar-wrap">
                  <i
                    style={{ height: Math.max(3, (d.count / max) * 100) + '%' }}
                  />
                </div>
                <span>{d.label}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="panel stat-card">
          <h2>
            <Trophy />
            Партии с ботом
          </h2>
          <div className="game-metrics">
            {['win', 'draw', 'loss'].map((k, i) => (
              <div key={k}>
                <b>{games.filter((r) => r.kind === k).length}</b>
                <small>{['Победы', 'Ничьи', 'Поражения'][i]}</small>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="stats-stack">
        <section className="panel stat-card">
          <h2>
            <Bookmark />
            Избранные задачи <small>{saved.length}</small>
          </h2>
          {saved.length ? (
            saved.map((p) => (
              <button className="list-link" key={p.id} onClick={() => open(p)}>
                <span>
                  {title(p)}
                  <small>{p.label}</small>
                </span>
                <ArrowUpRight size={16} />
              </button>
            ))
          ) : (
            <p>
              Нажмите закладку на карточке задачи, чтобы вернуться к ней здесь.
            </p>
          )}
        </section>
        <section className="panel stat-card">
          <h2>
            <BarChart3 />
            Последние результаты
          </h2>
          {results.length ? (
            results
              .slice(-10)
              .reverse()
              .map((r) => (
                <div className="result-row" key={r.id}>
                  <span>
                    {r.name}
                    <small>{r.date.split('-').reverse().join('.')}</small>
                  </span>
                  <strong>{names[r.kind]}</strong>
                </div>
              ))
          ) : (
            <p>Здесь появятся решённые задачи и сыгранные партии.</p>
          )}
        </section>
      </div>
    </div>
  )
}
