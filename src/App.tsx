import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_POSITION, type Square, type Color } from 'chess.js'
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Bookmark,
  Bot,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Eye,
  Flag,
  Layers3,
  Lightbulb,
  NotebookText,
  Plus,
  Puzzle as PuzzleIcon,
  Settings2,
  Signal,
  SkipForward,
  SlidersHorizontal,
  Target,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Board, IconButton } from './Board'
import { BotPromo, Modal, Select, Statistics, Today } from './Widgets'
import { analyse } from './engine'
import { draw } from './catalog'
import {
  all,
  botLevels,
  dayKey,
  defaultGame,
  defaultRound,
  difficulty,
  gameResult,
  instruction,
  levels,
  loadBot,
  loadRound,
  mateCount,
  notation,
  read,
  replay,
  save,
  side,
  sourceNames,
  title,
  type Filter,
  type Puzzle,
  type Result,
  type Round,
} from './model'

type Tab = 'train' | 'bot' | 'stats'
const getTab = (): Tab =>
  location.hash === '#bot'
    ? 'bot'
    : location.hash === '#stats'
      ? 'stats'
      : 'train'
const navs = [
  { key: 'train', icon: PuzzleIcon, label: 'Задачи' },
  { key: 'bot', icon: Bot, label: 'Игра с ботом' },
  { key: 'stats', icon: BarChart3, label: 'Статистика' },
] as const
const themeOptions = {
  all: 'Все темы',
  mate: 'Все задачи на мат',
  mateIn1: 'Мат в один ход',
  mateIn2: 'Мат в два хода',
  tactic: 'Тактические комбинации',
  fork: 'Вилка',
  pin: 'Связка',
  sacrifice: 'Жертва материала',
}
function visibleId(p: Puzzle) {
  return p.source === 'generated'
    ? 'ГЕНЕРАТОР'
    : p.id === 'Ta2f3199'
      ? 'NC–2024'
      : p.id.toUpperCase()
}
function sourceDetail(p: Puzzle) {
  return p.id === 'Ta2f3199' ? 'Магнус Карлсен — Дин Лижэнь' : p.detail
}
function Brand() {
  return (
    <a href="#train" className="brand" aria-label="Гамбит — шахматные задачи">
      <img src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" />
      <span>
        Гамбит<span className="brand-dot">.</span>
      </span>
    </a>
  )
}
function App() {
  const [tab, setTab] = useState<Tab>(getTab),
    [round, setRound] = useState(loadRound),
    [bot, setBot] = useState(loadBot)
  const [results, setResults] = useState<Result[]>(() => read('results', [])),
    [saved, setSaved] = useState<Puzzle[]>(() => read('saved', []))
  const [filter, setFilter] = useState<Filter>(() => read('filter', all)),
    [draft, setDraft] = useState<Filter>(filter)
  const [modal, setModal] = useState(''),
    [feedback, setFeedback] = useState(''),
    [loadError, setLoadError] = useState(''),
    [busy, setBusy] = useState(false),
    [checking, setChecking] = useState(false)
  const [review, setReview] = useState<number | null>(null),
    [retry, setRetry] = useState(0),
    [engineError, setEngineError] = useState('')
  const [sound, setSound] = useState(() => read('sound', false)),
    [legal, setLegal] = useState(() => read('legal', true)),
    [storageOK, setStorageOK] = useState(true)
  const [botSetup, setBotSetup] = useState({
    level: bot.level,
    color: bot.color as string,
  })
  const audio = useRef<AudioContext | null>(null),
    alternative = useRef<AbortController | null>(null),
    inFlight = useRef(false)

  const persist = useCallback((key: string, value: unknown) => {
    if (!save(key, value)) setStorageOK(false)
  }, [])
  useEffect(() => {
    persist('round', round)
  }, [round, persist])
  useEffect(() => {
    persist('bot', bot)
  }, [bot, persist])
  useEffect(() => {
    persist('filter', filter)
  }, [filter, persist])
  useEffect(() => {
    persist('sound', sound)
    persist('legal', legal)
  }, [sound, legal, persist])
  useEffect(() => {
    const fn = () => {
      setTab(getTab())
      setModal('')
      setLoadError('')
      setFeedback('')
      setReview(null)
    }
    window.addEventListener('hashchange', fn)
    return () => window.removeEventListener('hashchange', fn)
  }, [])
  useEffect(() => {
    const fn = (e: StorageEvent) => {
      if (e.key === 'gambit.v1.results') setResults(read('results', []))
      if (e.key === 'gambit.v1.saved') setSaved(read('saved', []))
    }
    window.addEventListener('storage', fn)
    return () => window.removeEventListener('storage', fn)
  }, [])
  useEffect(
    () => () => {
      alternative.current?.abort()
    },
    [tab, round.token],
  )
  const go = (value: Tab) => {
    location.hash = value
  }
  const playSound = useCallback(() => {
    if (!sound) return
    try {
      const ctx = (audio.current ??= new AudioContext())
      void ctx.resume()
      const osc = ctx.createOscillator(),
        g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(400, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(145, ctx.currentTime + 0.065)
      g.gain.setValueAtTime(0.065, ctx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.075)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.08)
    } catch {
      /* Audio is optional. */
    }
  }, [sound])
  const record = useCallback(
    (r: Result) => {
      const past = read<Result[]>('results', [])
      if (past.some((x) => x.id === r.id)) return
      const next = [...past, r]
      persist('results', next)
      setResults(next)
    },
    [persist],
  )
  function puzzleRecord(r: Round, kind: Result['kind']) {
    record({
      id: r.token,
      date: dayKey(),
      kind,
      clean: r.mistakes === 0 && r.hints === 0,
      puzzle: r.p.id,
      name: title(r.p),
    })
  }
  const isBot = tab === 'bot',
    p = round.p,
    mine = isBot ? bot.color : side(p)
  const game = useMemo(() => replay(DEFAULT_POSITION, bot.moves), [bot.moves])
  const chess = useMemo(
    () =>
      isBot
        ? game
        : replay(p.fen, round.played.slice(0, review ?? round.played.length)),
    [game, isBot, p.fen, round.played, review],
  )
  const end = gameResult(game, bot.resigned, bot.color)
  const finished = round.status !== 'active'
  const myTurn = chess.turn() === mine
  useEffect(() => {
    if (!end) return
    const kind = bot.resigned
      ? 'loss'
      : game.isCheckmate()
        ? game.turn() === bot.color
          ? 'loss'
          : 'win'
        : 'draw'
    record({
      id: bot.token,
      date: dayKey(),
      kind,
      clean: true,
      name: 'Партия с ботом',
    })
  }, [end, bot, game, record])
  useEffect(() => {
    if (!isBot || end || game.turn() === bot.color) return
    const abort = new AbortController()
    setEngineError('')
    const timer = setTimeout(() => {
      analyse('', bot.moves, bot.level, abort.signal)
        .then((r) => {
          if (abort.signal.aborted) return
          const m = game.moves({ verbose: true }).find((m) => m.lan === r.move)
          if (!m) throw Error('Движок не вернул ход. Повторите попытку.')
          setBot((g) => ({ ...g, moves: [...g.moves, m.lan] }))
          playSound()
        })
        .catch((e) => {
          if (!abort.signal.aborted) setEngineError(e.message)
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [isBot, game, bot, playSound, end, retry])
  useEffect(() => {
    if (tab !== 'train' || finished || myTurn || review !== null) return
    const reply = round.line[round.played.length]
    const t = setTimeout(() => {
      setRound((r) => ({ ...r, played: [...r.played, reply], hintStep: 0 }))
      playSound()
      setFeedback('Верно. Найдите продолжение.')
    }, 450)
    return () => clearTimeout(t)
  }, [tab, round, finished, myTurn, playSound, review])
  async function next(f = filter) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setLoadError('')
    try {
      const seen = read<string[]>('seen', [])
      if (!seen.includes(p.id)) seen.push(p.id)
      const { p: newPuzzle, seen: visited } = await draw(f, seen, p.id, saved)
      if (
        round.status === 'active' &&
        (modal !== 'filter' ||
          round.played.length ||
          round.hints ||
          round.mistakes)
      )
        puzzleRecord(round, 'skipped')
      persist('seen', visited)
      setFilter(f)
      setRound(defaultRound(newPuzzle))
      setReview(null)
      setFeedback('')
      setModal('')
    } catch (e) {
      setLoadError(
        (e as Error).message === 'catalog'
          ? 'Каталог не загрузился. Проверьте соединение и повторите.'
          : (e as Error).message,
      )
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  function accept(move: string, line = round.line) {
    const played = [...round.played, move],
      done = played.length >= line.length
    const r: Round = {
      ...round,
      played,
      line,
      status: done ? 'solved' : 'active',
      hintStep: 0,
    }
    setRound(r)
    playSound()
    if (done) {
      puzzleRecord(r, 'solved')
      setFeedback('')
    } else setFeedback('Верно. Ответ соперника…')
  }
  function wrong() {
    setRound((r) => ({ ...r, mistakes: r.mistakes + 1 }))
    setFeedback('Этот ход упускает решение. Попробуйте ещё раз.')
  }
  async function move(from: Square, to: Square, prom = '') {
    const u = from + to + prom
    if (isBot) {
      if (end || !myTurn) return
      playSound()
      setBot((g) => ({ ...g, moves: [...g.moves, u] }))
      return
    }
    if (finished || !myTurn || checking || busy) return
    const pos = round.played.length
    if (u === round.line[pos]) {
      accept(u)
      return
    }
    const test = replay(p.fen, [...round.played, u])
    if (test.isCheckmate()) {
      accept(u, [...round.played, u])
      return
    }
    const n = mateCount(p)
    if (n && round.line.length - pos > 1) {
      const abort = new AbortController()
      alternative.current = abort
      setChecking(true)
      setFeedback('Проверяем ваш вариант…')
      try {
        const a = await analyse(test.fen(), [], 2, abort.signal, true)
        if (abort.signal.aborted) return
        const budget = round.line.length - pos - 1
        if (a.mate !== null && a.mate < 0 && -2 * a.mate <= budget) {
          const pv = a.pv.slice(0, -2 * a.mate)
          const final = replay(test.fen(), pv)
          if (final.isCheckmate()) {
            accept(u, [...round.played, u, ...pv])
            return
          }
        }
        wrong()
      } catch {
        if (!abort.signal.aborted)
          setFeedback('Проверка варианта недоступна. Повторите ход.')
      } finally {
        setChecking(false)
      }
    } else wrong()
  }
  function hint() {
    const n = Math.min(2, round.hintStep + 1)
    setRound((r) => ({ ...r, hints: r.hints + 1, hintStep: n }))
    const expected = round.line[round.played.length]
    setFeedback(
      n === 1
        ? 'Посмотрите на фигуру на ' + expected.slice(0, 2) + '.'
        : 'Попробуйте ход ' +
            expected.slice(0, 2) +
            ' → ' +
            expected.slice(2, 4) +
            '.',
    )
  }
  function reveal() {
    puzzleRecord(round, 'revealed')
    setRound((r) => ({ ...r, status: 'revealed', played: r.line, hintStep: 0 }))
    setReview(0)
    setFeedback('')
    setModal('')
  }
  function bookmark() {
    const old = read<Puzzle[]>('saved', []),
      s = old.some((q) => q.id === p.id)
        ? old.filter((q) => q.id !== p.id)
        : [...old, p]
    setSaved(s)
    persist('saved', s)
  }
  function openSaved(item: Puzzle) {
    if (round.status === 'active' && round.p.id !== item.id)
      puzzleRecord(round, 'skipped')
    if (round.p.id !== item.id || finished) setRound(defaultRound(item))
    setFeedback('')
    setReview(null)
    go('train')
  }
  function setup() {
    setBotSetup({ color: bot.color, level: bot.level })
    setModal('newgame')
  }
  function newGame() {
    if (bot.moves.length && !end)
      record({
        id: bot.token,
        date: dayKey(),
        kind: 'loss',
        clean: true,
        name: 'Партия с ботом',
      })
    const color =
      botSetup.color === 'random'
        ? Math.random() < 0.5
          ? 'w'
          : 'b'
        : (botSetup.color as Color)
    setBot({ ...defaultGame(), color, level: botSetup.level })
    setEngineError('')
    setModal('')
  }
  const savedNow = saved.some((q) => q.id === p.id),
    step = review ?? round.played.length,
    atMove = round.line[round.played.length] || ''
  const active = isBot
    ? !end && myTurn
    : !finished && myTurn && !checking && !busy
  const msg = isBot
    ? end ||
      (!myTurn
        ? engineError
          ? 'Ход приостановлен'
          : 'Бот думает…'
        : chess.isCheck()
          ? 'Шах. Ваш ход'
          : 'Ваш ход')
    : finished
      ? round.status === 'solved'
        ? 'Задача решена'
        : 'Разбор решения'
      : checking
        ? 'Проверка…'
        : myTurn
          ? 'Ваш ход'
          : 'Ответ соперника…'
  const filterOn = Object.entries(filter).some(([, v]) => v !== 'all')
  return (
    <>
      <header className="header">
        <div className="header-inner">
          <Brand />
          <nav aria-label="Основная навигация">
            {navs.map(({ key, icon: Icon, label }) => (
              <a
                key={key}
                href={'#' + key}
                aria-current={tab === key ? 'page' : undefined}
                className={tab === key ? 'active' : ''}
              >
                <Icon size={17} />
                {label}
              </a>
            ))}
          </nav>
          <div className="header-actions">
            <IconButton
              label={sound ? 'Выключить звук' : 'Включить звук'}
              onClick={() => setSound(!sound)}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </IconButton>
            <IconButton label="Настройки" onClick={() => setModal('settings')}>
              <Settings2 />
            </IconButton>
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="page-head">
          <div>
            <div className="eyebrow head-kicker">
              <i />
              {tab === 'train'
                ? 'ТРЕНАЖЁР ТАКТИКИ'
                : isBot
                  ? 'СВОБОДНАЯ ИГРА'
                  : 'ЛИЧНЫЙ ПРОГРЕСС'}
            </div>
            <h1>
              {tab === 'train'
                ? 'Шахматные задачи'
                : isBot
                  ? 'Игра с ботом'
                  : 'Статистика'}
            </h1>
            <p>
              {tab === 'train'
                ? 'Находите лучшие ходы в турнирных партиях и шахматной классике.'
                : isBot
                  ? 'Сыграйте партию в своём темпе и выберите силу соперника.'
                  : 'Ваши задачи, партии и избранные позиции на этом устройстве.'}
            </p>
          </div>
          {tab === 'train' ? (
            <button
              className={
                'btn outline filter-button ' + (filterOn ? 'filtered' : '')
              }
              onClick={() => {
                setDraft(filter)
                setLoadError('')
                setModal('filter')
              }}
            >
              <SlidersHorizontal size={16} />
              {filterOn ? 'Моя подборка' : 'Все задачи'}
              <ChevronDown size={14} />
            </button>
          ) : isBot ? (
            <button className="btn outline" onClick={setup}>
              <Plus size={17} />
              Новая партия
            </button>
          ) : null}
        </div>
        {tab === 'stats' ? (
          <Statistics results={results} saved={saved} open={openSaved} />
        ) : (
          <div className="play-layout">
            <Board
              key={isBot ? 'game' : 'puzzle'}
              game={chess}
              human={mine}
              enabled={active}
              status={msg}
              showLegal={legal}
              compactGoal={
                isBot
                  ? 'Против Stockfish · ' + botLevels[bot.level]
                  : title(p) +
                    ' · Ход ' +
                    (side(p) === 'w' ? 'белых' : 'чёрных')
              }
              hint={
                !isBot && !finished && round.hintStep
                  ? atMove.slice(0, round.hintStep === 1 ? 2 : 4)
                  : ''
              }
              last={
                isBot
                  ? bot.moves.at(-1) || ''
                  : step
                    ? round.played[step - 1]
                    : ''
              }
              onMove={move}
            />
            <aside className="rail">
              {!isBot ? (
                <section className="panel task-card">
                  <div className="task-head">
                    <span className="eyebrow">
                      <PuzzleIcon size={15} />
                      ЗАДАЧА <b>/</b> {visibleId(p)}
                    </span>
                    <IconButton
                      active={savedNow}
                      label={
                        savedNow
                          ? 'Убрать из избранного'
                          : 'Добавить в избранное'
                      }
                      onClick={bookmark}
                    >
                      <Bookmark
                        size={17}
                        fill={savedNow ? 'currentColor' : 'none'}
                      />
                    </IconButton>
                  </div>
                  <h2>{title(p)}</h2>
                  <div className="chips">
                    <span className="chip side-chip">
                      <i className={side(p)} />
                      Ход {side(p) === 'w' ? 'белых' : 'чёрных'}
                    </span>
                    <span className="chip level-chip">
                      <Signal size={15} />
                      {levels[difficulty(p)]}
                    </span>
                  </div>
                  <p className="instruction">{instruction(p)}</p>
                  <div className="source-box">
                    <span className="source-icon">
                      {p.source === 'book' ? (
                        <BookOpen />
                      ) : p.source === 'generated' ? (
                        <Layers3 />
                      ) : (
                        <Trophy />
                      )}
                    </span>
                    <div>
                      <small>
                        {p.source === 'book'
                          ? 'Из книги'
                          : p.source === 'generated'
                            ? 'Источник'
                            : 'Из партии'}
                      </small>
                      {p.url ? (
                        <a href={p.url} target="_blank" rel="noreferrer">
                          {p.label}
                          <ArrowUpRight size={13} />
                        </a>
                      ) : (
                        <strong>{p.label}</strong>
                      )}
                      {sourceDetail(p) && (
                        <span className="source-detail">{sourceDetail(p)}</span>
                      )}
                    </div>
                  </div>
                  {finished ? (
                    <div className="finished">
                      <strong>
                        {round.status === 'solved' ? (
                          <>
                            <CheckCheck size={18} />
                            Задача решена!
                          </>
                        ) : (
                          <>
                            <Eye size={17} />
                            Разбор решения
                          </>
                        )}
                      </strong>
                      <p>{notation(p.fen, round.line)}</p>
                      <div className="review-controls">
                        <IconButton
                          disabled={step === 0}
                          label="Предыдущий ход"
                          onClick={() => setReview(step - 1)}
                        >
                          <ChevronLeft />
                        </IconButton>
                        <span>
                          Ход {step} из {round.line.length}
                        </span>
                        <IconButton
                          disabled={step === round.line.length}
                          label="Следующий ход"
                          onClick={() => setReview(step + 1)}
                        >
                          <ChevronRight />
                        </IconButton>
                      </div>
                      <button
                        className="btn primary wide"
                        disabled={busy}
                        onClick={() => next()}
                      >
                        {busy ? 'Подбираем…' : 'Следующая задача'}
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  ) : (
                    <>
                      {feedback && (
                        <p className="feedback" role="status">
                          {feedback}
                        </p>
                      )}
                      <div className="task-actions">
                        <button
                          className="btn primary"
                          disabled={!active || round.hintStep >= 2}
                          onClick={hint}
                        >
                          <Lightbulb size={17} />
                          Подсказка
                        </button>
                        <button
                          className="btn secondary"
                          disabled={busy || checking}
                          onClick={() => next()}
                        >
                          <SkipForward size={16} />
                          {busy ? 'Подбор…' : 'Пропустить'}
                        </button>
                      </div>
                      <button
                        className="solution-link"
                        disabled={checking || busy}
                        onClick={() => setModal('reveal')}
                      >
                        <Eye size={14} /> Показать решение
                      </button>
                    </>
                  )}
                  {loadError && !modal && (
                    <p className="error" role="alert">
                      {loadError}
                    </p>
                  )}
                </section>
              ) : (
                <section className="panel task-card bot-card">
                  <div className="eyebrow">
                    <Bot size={16} />
                    ВАШ СОПЕРНИК
                  </div>
                  <h2>Stockfish</h2>
                  <div className="chips">
                    <span className="chip level-chip">
                      <Signal size={15} />
                      {botLevels[bot.level]}
                    </span>
                    <span className="chip">Версия 17.1</span>
                  </div>
                  <p className="instruction">
                    {end ||
                      (!myTurn
                        ? 'Соперник выбирает ход.'
                        : 'Выберите фигуру и сделайте ход.')}
                  </p>
                  <div className="move-log">
                    <div>
                      <NotebookText size={15} />
                      Запись партии
                    </div>
                    <p>
                      {bot.moves.length
                        ? notation(DEFAULT_POSITION, bot.moves)
                        : 'Пока нет ходов'}
                    </p>
                  </div>
                  {engineError && !end && !myTurn && (
                    <div className="feedback" role="alert">
                      {engineError}
                      <button
                        className="btn outline"
                        onClick={() => setRetry(retry + 1)}
                      >
                        Повторить
                      </button>
                    </div>
                  )}
                  <div className="task-actions">
                    <button className="btn primary" onClick={setup}>
                      <Plus size={16} />
                      Новая партия
                    </button>
                    <button
                      className="btn secondary"
                      disabled={!!end || !bot.moves.length}
                      onClick={() => setModal('resign')}
                    >
                      <Flag size={15} />
                      Сдаться
                    </button>
                  </div>
                </section>
              )}
              <Today results={results} />
              {!isBot ? (
                <BotPromo play={() => go('bot')} />
              ) : (
                <button
                  className="back-training panel"
                  onClick={() => go('train')}
                >
                  <PuzzleIcon />
                  <span>К шахматным задачам</span>
                  <ArrowRight size={17} />
                </button>
              )}
            </aside>
          </div>
        )}
      </main>
      <footer className="footer">
        <span>
          <i className={storageOK ? 'local-dot' : 'warn-dot'} />
          {storageOK
            ? 'Прогресс хранится на этом устройстве'
            : 'Хранилище недоступно. Прогресс сохранён только на время сеанса.'}
        </span>
        <button onClick={() => setModal('about')}>
          <CircleHelp size={14} />О тренажёре
        </button>
      </footer>
      {modal && (
        <Modal
          label={
            {
              filter: 'Подбор задач',
              settings: 'Настройки',
              about: 'О тренажёре',
              reveal: 'Показать решение?',
              resign: 'Сдаться в партии?',
              newgame: 'Новая партия',
            }[modal] || ''
          }
          close={() => setModal('')}
        >
          {modal === 'filter' && (
            <>
              <Select
                label="Источник"
                value={draft.source}
                options={sourceNames}
                change={(source) =>
                  setDraft({
                    ...draft,
                    source,
                    theme: source === 'generated' ? 'mateIn1' : draft.theme,
                    level: source === 'generated' ? 'easy' : draft.level,
                  })
                }
              />
              <Select
                label="Тема"
                value={draft.theme}
                options={
                  draft.source === 'generated'
                    ? { mateIn1: 'Мат в один ход' }
                    : themeOptions
                }
                change={(theme) => setDraft({ ...draft, theme })}
              />
              <Select
                label="Сложность"
                value={draft.level}
                options={
                  draft.source === 'generated' ? { easy: levels.easy } : levels
                }
                change={(level) => setDraft({ ...draft, level })}
              />
              {loadError && (
                <p className="error" role="alert">
                  {loadError}
                </p>
              )}
              <div className="modal-actions">
                <button className="btn outline" onClick={() => setDraft(all)}>
                  Сбросить
                </button>
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={() => next(draft)}
                >
                  {busy ? 'Подбираем…' : 'Начать подборку'}
                  <ArrowRight size={16} />
                </button>
              </div>
            </>
          )}
          {modal === 'settings' && (
            <>
              <label className="check-row">
                <span>
                  <Volume2 size={17} />
                  Звук ходов
                </span>
                <input
                  type="checkbox"
                  checked={sound}
                  onChange={(e) => setSound(e.target.checked)}
                />
              </label>
              <label className="check-row">
                <span>
                  <Target size={17} />
                  Показывать доступные ходы
                </span>
                <input
                  type="checkbox"
                  checked={legal}
                  onChange={(e) => setLegal(e.target.checked)}
                />
              </label>
              <button className="btn primary wide" onClick={() => setModal('')}>
                Готово
              </button>
            </>
          )}
          {modal === 'about' && (
            <div className="about">
              <p>
                «Гамбит» объединяет тактику из базы Lichess, турнирных
                трансляций и книг Капабланки и Ласкера. Генератор создаёт новые
                позиции с единственным матом в один ход.
              </p>
              <p>
                Нажмите на фигуру, затем на поле назначения или перетащите
                фигуру. С клавиатуры используйте стрелки и Enter. После решения
                можно пройти комбинацию по ходам.
              </p>
              <p>
                Точность — доля начатых и завершённых задач, решённых без ошибок
                и подсказок, с учётом пропусков. Серия — число таких решений
                подряд.
              </p>
              <a
                href="https://github.com/nanomen/chess_puzzle#источники"
                target="_blank"
                rel="noreferrer"
              >
                Источники и лицензии <ArrowUpRight size={15} />
              </a>
            </div>
          )}
          {modal === 'reveal' && (
            <>
              <p>
                Вы сможете пройти комбинацию по ходам. Эта попытка попадёт в
                статистику как разбор.
              </p>
              <div className="modal-actions">
                <button className="btn outline" onClick={() => setModal('')}>
                  Продолжить
                </button>
                <button className="btn primary" onClick={reveal}>
                  Показать
                </button>
              </div>
            </>
          )}
          {modal === 'resign' && (
            <>
              <p>Боту будет засчитана победа в этой партии.</p>
              <div className="modal-actions">
                <button className="btn outline" onClick={() => setModal('')}>
                  Продолжить
                </button>
                <button
                  className="btn primary"
                  onClick={() => {
                    setBot((g) => ({ ...g, resigned: true }))
                    setModal('')
                  }}
                >
                  Сдаться
                </button>
              </div>
            </>
          )}
          {modal === 'newgame' && (
            <>
              <Select
                label="Сложность соперника"
                value={String(botSetup.level)}
                options={Object.fromEntries(botLevels.map((l, i) => [i, l]))}
                change={(v) => setBotSetup({ ...botSetup, level: +v })}
              />
              <Select
                label="Ваша сторона"
                value={botSetup.color}
                options={{ w: 'Белые', b: 'Чёрные', random: 'Случайная' }}
                change={(color) => setBotSetup({ ...botSetup, color })}
              />
              {bot.moves.length > 0 && !end && (
                <p>Текущая партия завершится вашей сдачей.</p>
              )}
              <button className="btn primary wide" onClick={newGame}>
                Начать партию <ArrowRight size={16} />
              </button>
            </>
          )}
        </Modal>
      )}
    </>
  )
}
export default App
