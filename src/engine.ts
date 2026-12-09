export type Analysis = { move: string; pv: string[]; mate: number | null }
export function analyse(
  fen: string,
  moves: string[],
  level: number,
  signal: AbortSignal,
  verify = false,
): Promise<Analysis> {
  return new Promise((resolve, reject) => {
    const w = new Worker(
      import.meta.env.BASE_URL + 'engine/stockfish-17.1-lite-single-03e3232.js',
    )
    let pv: string[] = [],
      mate: number | null = null
    function stop() {
      clearTimeout(timer)
      w.terminate()
      signal.removeEventListener('abort', cancel)
    }
    function cancel() {
      stop()
      reject(new DOMException('Aborted', 'AbortError'))
    }
    const timer = setTimeout(() => {
      stop()
      reject(Error('Движок не ответил. Попробуйте ещё раз.'))
    }, 45000)
    if (signal.aborted) {
      cancel()
      return
    }
    signal.addEventListener('abort', cancel, { once: true })
    w.onerror = () => {
      stop()
      reject(
        Error(
          'Не удалось загрузить движок. Проверьте соединение и повторите ход.',
        ),
      )
    }
    w.onmessage = (e) => {
      const line = String(e.data)
      if (line === 'uciok') {
        w.postMessage('setoption name Hash value 16')
        w.postMessage(
          'setoption name Skill Level value ' +
            (verify ? 20 : [0, 7, 17][level]),
        )
        w.postMessage('isready')
      } else if (line === 'readyok') {
        w.postMessage(
          'position ' +
            (fen ? 'fen ' + fen : 'startpos') +
            (moves.length ? ' moves ' + moves.join(' ') : ''),
        )
        w.postMessage(
          'go ' + (verify ? 'movetime 1100' : 'depth ' + [3, 8, 13][level]),
        )
      } else if (line.startsWith('info depth') && line.includes(' pv ')) {
        pv = line.split(' pv ')[1].trim().split(/\s+/)
        const score = /score mate (-?\d+)/.exec(line)
        mate = score ? Number(score[1]) : null
      } else if (line.startsWith('bestmove ')) {
        const move = line.split(' ')[1]
        stop()
        resolve({ move, pv, mate })
      }
    }
    w.postMessage('uci')
  })
}
