import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  Maximize2,
  Minimize2,
  Grid2X2,
  RotateCw,
} from 'lucide-react'
import { Chess, type Color, type Square, type PieceSymbol } from 'chess.js'
import { legalTargets, pieceName } from './model'

export function IconButton({
  label,
  children,
  onClick,
  active = false,
  disabled = false,
}: {
  label: string
  children: React.ReactNode
  onClick: () => void
  active?: boolean
  disabled?: boolean
}) {
  return (
    <button
      className={'icon-btn ' + (active ? 'on' : '')}
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
export function Piece({ color, type }: { color: Color; type: PieceSymbol }) {
  return (
    <img
      className="piece"
      alt=""
      draggable="false"
      src={
        import.meta.env.BASE_URL +
        'pieces/' +
        color +
        type.toUpperCase() +
        '.svg'
      }
    />
  )
}
type Props = {
  game: Chess
  human: Color
  enabled: boolean
  status: string
  hint: string
  last: string
  onMove: (from: Square, to: Square, prom?: string) => void
  compactGoal: string
  showLegal: boolean
}
export function Board({
  game,
  human,
  enabled,
  status,
  hint,
  last,
  onMove,
  compactGoal,
  showLegal,
}: Props) {
  const [flip, setFlip] = useState(false),
    [large, setLarge] = useState(false),
    [selected, select] = useState<Square | null>(null),
    [keySquare, setKeySquare] = useState<Square>('e4')
  const [promotion, setPromotion] = useState<{
    from: Square
    to: Square
  } | null>(null)
  const [ghost, setGhost] = useState<{
    from: Square
    type: PieceSymbol
    x: number
    y: number
    size: number
  } | null>(null)
  const container = useRef<HTMLDivElement>(null),
    drag = useRef<{ s: Square; x: number; y: number } | null>(null),
    dragged = useRef(false)
  const fen = game.fen()
  useEffect(() => {
    select(null)
    setPromotion(null)
    setGhost(null)
    drag.current = null
  }, [fen, enabled])
  useEffect(() => {
    if (!large) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLarge(false)
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [large])
  const white = (human === 'w') !== flip
  const files = Array.from(white ? 'abcdefgh' : 'hgfedcba'),
    ranks = Array.from(white ? '87654321' : '12345678')
  const targets = useMemo(() => legalTargets(game, selected), [game, selected])
  function tryMove(from: Square, to: Square) {
    if (!enabled) return
    const moves = game
      .moves({ square: from, verbose: true })
      .filter((m) => m.to === to)
    if (!moves.length) return
    if (moves.some((m) => m.promotion)) setPromotion({ from, to })
    else onMove(from, to)
    select(null)
  }
  function tap(s: Square) {
    if (!enabled) return
    if (selected && targets.includes(s)) {
      tryMove(selected, s)
      return
    }
    select(game.get(s)?.color === human && s !== selected ? s : null)
  }
  return (
    <section
      className={'board-panel panel ' + (large ? 'expanded' : '')}
      aria-label="Шахматная доска"
    >
      <div className="board-top">
        <span className="board-name">
          <Grid2X2 size={17} />
          Игровая доска
        </span>
        <div className="board-tools">
          <IconButton label="Повернуть доску" onClick={() => setFlip(!flip)}>
            <ArrowLeftRight size={16} />
          </IconButton>
          <i />
          <IconButton
            label={large ? 'Свернуть доску' : 'Увеличить доску'}
            onClick={() => setLarge(!large)}
          >
            {large ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </IconButton>
        </div>
      </div>
      <div className="mobile-goal">{compactGoal}</div>
      <div className="board-frame">
        <div className="rank-labels" aria-hidden="true">
          {ranks.map((r) => (
            <span key={r}>{r}</span>
          ))}
        </div>
        <div
          ref={container}
          className="squares"
          role="group"
          aria-label="Клетки доски"
          onPointerDown={(e) => {
            dragged.current = false
            const cell = (e.target as Element).closest<HTMLElement>(
              '[data-square]',
            )
            const s = cell?.dataset.square as Square
            if (enabled && cell && game.get(s)?.color === human) {
              cell.setPointerCapture(e.pointerId)
              drag.current = { s, x: e.clientX, y: e.clientY }
            }
          }}
          onPointerMove={(e) => {
            const start = drag.current
            if (
              !start ||
              (Math.hypot(start.x - e.clientX, start.y - e.clientY) < 8 &&
                !dragged.current)
            )
              return
            const p = game.get(start.s)
            if (!p) return
            dragged.current = true
            select(start.s)
            setGhost({
              from: start.s,
              type: p.type,
              x: e.clientX,
              y: e.clientY,
              size: e.currentTarget.clientWidth / 8,
            })
          }}
          onPointerUp={(e) => {
            const start = drag.current
            setGhost(null)
            drag.current = null
            if (
              !start ||
              Math.hypot(start.x - e.clientX, start.y - e.clientY) < 8
            )
              return
            dragged.current = true
            const target = document
              .elementFromPoint(e.clientX, e.clientY)
              ?.closest<HTMLElement>('[data-square]')?.dataset.square as Square
            if (target) tryMove(start.s, target)
          }}
          onPointerCancel={() => {
            setGhost(null)
            drag.current = null
          }}
        >
          {ranks.flatMap((r, ri) =>
            files.map((f, fi) => {
              const s = (f + r) as Square,
                p = game.get(s),
                legal = targets.includes(s),
                highlight = last.slice(0, 2) === s || last.slice(2, 4) === s
              const hintFrom = hint.slice(0, 2) === s,
                hintTo = hint.slice(2, 4) === s
              return (
                <button
                  key={s}
                  data-square={s}
                  tabIndex={keySquare === s ? 0 : -1}
                  aria-label={
                    s +
                    (p
                      ? ', ' +
                        (p.color === 'w' ? 'белые' : 'чёрные') +
                        ', ' +
                        pieceName[p.type]
                      : '')
                  }
                  aria-pressed={selected === s}
                  className={
                    'sq ' +
                    ((ri + fi) % 2 ? 'dark' : 'light') +
                    (highlight ? ' previous' : '') +
                    (selected === s ? ' selected' : '') +
                    (ghost?.from === s ? ' dragging' : '') +
                    (hintFrom || hintTo ? ' hinted' : '')
                  }
                  onFocus={() => setKeySquare(s)}
                  onClick={() => {
                    if (dragged.current) {
                      dragged.current = false
                      return
                    }
                    tap(s)
                  }}
                  onKeyDown={(e) => {
                    const change: Record<string, [number, number]> = {
                      ArrowDown: [1, 0],
                      ArrowUp: [-1, 0],
                      ArrowLeft: [0, -1],
                      ArrowRight: [0, 1],
                    }
                    if (e.key === 'Escape') select(null)
                    const d = change[e.key]
                    if (!d) return
                    e.preventDefault()
                    const next =
                      files[Math.min(7, Math.max(0, fi + d[1]))] +
                      ranks[Math.min(7, Math.max(0, ri + d[0]))]
                    container.current
                      ?.querySelector<HTMLButtonElement>(
                        '[data-square="' + next + '"]',
                      )
                      ?.focus()
                  }}
                >
                  {p && <Piece color={p.color} type={p.type} />}
                  {legal && showLegal && (
                    <span className={p ? 'capture-target' : 'move-target'} />
                  )}
                </button>
              )
            }),
          )}
        </div>
        <div className="file-labels" aria-hidden="true">
          {files.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </div>
      </div>
      {ghost &&
        createPortal(
          <div
            aria-hidden="true"
            className="drag-piece"
            style={{
              left: ghost.x,
              top: ghost.y,
              width: ghost.size,
              height: ghost.size,
            }}
          >
            <Piece color={human} type={ghost.type} />
          </div>,
          document.body,
        )}
      <div className="board-foot">
        <div className="player">
          <span className={'avatar ' + human}>
            <Piece color={human} type="k" />
          </span>
          <div>
            <small>Ваша сторона</small>
            <strong>{human === 'w' ? 'Белые' : 'Чёрные'}</strong>
          </div>
        </div>
        <span className={'turn-status ' + (enabled ? 'ready' : '')}>
          {enabled ? <i /> : <RotateCw size={12} />} {status}
        </span>
      </div>
      {promotion && (
        <div className="promotion">
          <div className="panel">
            <strong>Превращение пешки</strong>
            <div>
              {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((p) => (
                <button
                  key={p}
                  aria-label={pieceName[p]}
                  onClick={() => {
                    onMove(promotion.from, promotion.to, p)
                    setPromotion(null)
                  }}
                >
                  <Piece type={p} color={human} />
                </button>
              ))}
            </div>
            <button className="text-button" onClick={() => setPromotion(null)}>
              Отмена
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
