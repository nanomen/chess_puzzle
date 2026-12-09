"""Build the static catalog from a Lichess CSV, broadcast archives and public-domain chess books.
Usage: python scripts/import_catalog.py DATA_DIR STOCKFISH [NEW_ARCHIVE ...]
Needs python-chess and zstandard. See README for source links.
"""

import csv
import hashlib
import io
import json
import random
import re
import sys
from pathlib import Path

import chess
import chess.engine
import chess.pgn
import zstandard
from book_diagrams import diagrams

root = Path(__file__).resolve().parents[1]
inputs = Path(sys.argv[1])
out = root / "public/catalog"
out.mkdir(exist_ok=True)
rng = random.Random(2024)
seen = set()
rows = []


def write(name, data):
    (out / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))


def key(board):
    return " ".join(board.fen().split()[:4])


def add(board, moves, rating, theme, source, label, url, detail, identifier):
    if key(board) in seen or not board.is_valid() or not moves:
        return
    check = board.copy()
    for move in moves:
        check.push_uci(move)
    if theme.startswith("mateIn") and not check.is_checkmate():
        raise ValueError(identifier)
    seen.add(key(board))
    rows.append(
        {
            "id": identifier,
            "fen": board.fen(),
            "moves": " ".join(moves),
            "rating": rating,
            "theme": theme,
            "source": source,
            "label": label,
            "url": url,
            "detail": detail,
        }
    )


# Optional archive names append new tournament positions to a built catalog.
archive_names = sys.argv[3:]
if archive_names:
    rows = json.loads((out / "classics.json").read_text())
    first = json.loads((root / "src/data/first.json").read_text())
    for pack in out.glob("*.json"):
        for puzzle in json.loads(pack.read_text()):
            seen.add(" ".join(puzzle["fen"].split()[:4]))
else:
    preferred = [
        "smotheredMate",
        "backRankMate",
        "sacrifice",
        "fork",
        "pin",
        "skewer",
        "discoveredAttack",
        "deflection",
        "attraction",
        "promotion",
        "trappedPiece",
        "hangingPiece",
        "doubleCheck",
        "intermezzo",
        "clearance",
        "zugzwang",
        "defensiveMove",
    ]
    with (inputs / "puzzles.csv").open() as f:
        pool = [
            r
            for r in csv.DictReader(f)
            if int(r["Popularity"]) >= 85
            and int(r["NbPlays"]) >= 80
            and int(r["RatingDeviation"]) <= 115
            and int(r["Rating"]) <= 2750
        ]
    rng.shuffle(pool)
    for r in pool:
        if len(rows) == 16000:
            break
        b = chess.Board(r["FEN"])
        moves = r["Moves"].split()
        b.push_uci(moves.pop(0))
        tags = r["Themes"].split()
        theme = next(
            (t for t in tags if re.fullmatch(r"mateIn[1-5]", t)),
            next((x for x in preferred if x in tags), "advantage"),
        )
        if theme.startswith("mateIn"):
            theme = f"mateIn{(len(moves) + 1) // 2}"
        add(
            b,
            moves,
            int(r["Rating"]),
            theme,
            "lichess",
            "Lichess",
            r["GameUrl"],
            "",
            r["PuzzleId"],
        )
    print("Lichess", len(rows), flush=True)
    for i in range(0, len(rows), 1000):
        write(f"pack-{i // 1000}.json", rows[i : i + 1000])
    first = next(
        p
        for p in rows
        if p["theme"] == "mateIn2"
        and p["fen"].split()[1] == "w"
        and 1350 < p["rating"] < 1750
        and len(chess.Board(p["fen"]).piece_map()) >= 23
    )
    rows.clear()

with chess.engine.SimpleEngine.popen_uci(sys.argv[2]) as engine:
    engine.configure({"Threads": 1, "Hash": 32})

    def line(board, depth, must_mate=False):
        result = engine.analyse(board, chess.engine.Limit(depth=depth), multipv=2)
        if len(result) != 2:
            return None
        best, second = [r["score"].pov(board.turn) for r in result]
        mate = best.mate()
        if (
            mate
            and 0 < mate <= 5
            and second.score(mate_score=10000) < best.score(mate_score=10000)
        ):
            if second.mate() and 0 < second.mate() <= mate:
                return None
            moves = result[0]["pv"][: 2 * mate - 1]
            check = board.copy()
            for m in moves:
                check.push(m)
            if check.is_checkmate():
                return [m.uci() for m in moves], f"mateIn{mate}"
        if (
            not must_mate
            and best.score(mate_score=10000) > 180
            and best.score(mate_score=10000) - second.score(mate_score=10000) >= 140
        ):
            return [result[0]["pv"][0].uci()], "bestMove"
        return None

    books = [
        (13, "2q2rk1/1b3ppp/pp6/2p5/2P1N3/PP1Q4/1B3PPP/6K1"),
        (14, "2q1rrk1/1bpn1ppp/pp1p4/1B6/4N3/1P1QR3/PBP2PPP/6K1"),
        (15, "r3qrk1/1pp2ppp/p1np4/3Q4/8/P2B1N2/1PP2PPP/3R2K1"),
    ]
    for n, fen in books:
        b = chess.Board(fen + " w - - 0 1")
        result = line(b, 17)
        if result:
            add(
                b,
                result[0],
                0,
                result[1],
                "book",
                "Х. Р. Капабланка",
                "https://www.gutenberg.org/ebooks/33870",
                f"Основы шахмат · пример {n}",
                f"CF{n}",
            )
    # Chess Strategy, diagram 8. Follow the book's four opening plies and
    # verify the remaining mating attack against the engine's best defence.
    b = chess.Board("2b1qr1k/4n1pp/pN6/2R1N3/2Q5/8/P5PP/6K1 w - - 0 1")
    for u in ["b6c8", "e7c8", "c5c8", "e8c8"]:
        b.push_uci(u)
    result = line(b, 17, True)
    if result:
        add(
            b,
            result[0],
            0,
            result[1],
            "book",
            "Э. Ласкер",
            "https://www.gutenberg.org/ebooks/5614",
            "Шахматная стратегия · диаграмма 8, после 2… Фxc8",
            "EL8",
        )
    book_path = inputs / "lasker.txt"
    if book_path.exists() and (not archive_names or "lasker.txt" in archive_names):
        examined = 0
        imported_ids = {p["id"] for p in rows}
        for number, placement in diagrams(book_path.read_text()):
            if number == 1 or any(
                f"ELD{number}{side}" in imported_ids for side in ("w", "b")
            ):
                continue
            examined += 1
            for side in ("w", "b"):
                board = chess.Board(f"{placement} {side} - - 0 1")
                if not board.is_valid() or key(board) in seen:
                    continue
                quick = line(board, 11)
                if not quick:
                    continue
                verified = line(board, 16)
                if not verified or verified[0][0] != quick[0][0]:
                    continue
                add(
                    board,
                    verified[0],
                    0,
                    verified[1],
                    "book",
                    "Э. Ласкер",
                    "https://www.gutenberg.org/ebooks/5614",
                    f"Шахматная стратегия · по диаграмме {number}",
                    f"ELD{number}{side}",
                )
                break
        print("Book diagrams examined", examined, flush=True)
    events = {
        "FIDE World Championship Match 2024": "Матч за мировую корону",
        "FIDE Candidates 2024": "Турнир претендентов",
        "FIDE Women's Candidates 2024": "Турнир претенденток",
        "Tata Steel Masters 2024": "Tata Steel Masters",
        "Norway Chess": "Norway Chess",
        "Norway Chess - Women": "Norway Chess Women",
    }
    extra_events = {
        "FIDE World Championship Match 2023": "Матч за мировую корону",
        "FIDE Women's World Cup": "Кубок мира · женщины",
        "FIDE World Cup": "Кубок мира",
        "World Cup 2023 Open": "Кубок мира",
        "World Cup 2023": "Кубок мира",
        "45th FIDE Chess Olympiad": "Шахматная олимпиада",
        "45th FIDE Women's Chess Olympiad": "Шахматная олимпиада · женщины",
        "FIDE Grand Swiss 2025": "Grand Swiss",
        "FIDE Women's Grand Swiss 2025": "Grand Swiss · женщины",
        "Sinquefield Cup 2024": "Кубок Синкфилда",
        "2024 Sinquefield Cup": "Кубок Синкфилда",
        "FIDE Candidates Tournament 2026": "Турнир претендентов",
        "FIDE Women’s Candidates Tournament 2026": "Турнир претенденток",
    }
    events.update(extra_events)

    def games_in_archive(path):
        with (
            path.open("rb") as f,
            zstandard.ZstdDecompressor().stream_reader(f) as reader,
            io.TextIOWrapper(reader, errors="replace") as text,
        ):
            chunk = []
            for text_line in text:
                if text_line.startswith('[Event "') and chunk:
                    yield "".join(chunk)
                    chunk.clear()
                chunk.append(text_line)
            if chunk:
                yield "".join(chunk)

    game_counts = {}
    visited_games = set()
    archives = (
        [inputs / name for name in archive_names if name.endswith(".pgn.zst")]
        if archive_names
        else sorted(inputs.glob("*.pgn.zst"))
    )
    for path in archives:
        for chunk in games_in_archive(path):
            event = re.match(r'\[Event "([^"]+)"', chunk)
            if not event or event[1] not in events:
                continue
            event = event[1]
            if event in extra_events:
                # Prioritise top boards at mass participation championships.
                ratings = [
                    int(n) for n in re.findall(r'\[(?:White|Black)Elo "(\d+)"\]', chunk)
                ]
                threshold = 2390 if "Women" in event else 2590
                if len(ratings) != 2 or min(ratings) < threshold:
                    continue
                if game_counts.get(event, 0) >= 100:
                    continue
            game = chess.pgn.read_game(io.StringIO(chunk))
            url = game.headers.get("GameURL")
            if game.errors or not url or url in visited_games:
                continue
            visited_games.add(url)
            game_counts[event] = game_counts.get(event, 0) + 1
            board = game.board()
            # Keep the opening exercise anchored to its exact broadcast position.
            if url.endswith("/Whq5YPU7/6aW7WPcB"):
                featured_board = board.copy()
                for move in game.mainline_moves():
                    featured_board.push(move)
                    if featured_board.fen().split()[:2] == [
                        "3r1q1k/p2n2pp/5p2/3BbP1Q/2PpR3/3P4/Pr3B1P/5R1K",
                        "w",
                    ]:
                        add(
                            featured_board,
                            ["h5h7", "h8h7", "e4h4"],
                            0,
                            "mateIn2",
                            "event",
                            "Norway Chess · 2024",
                            url,
                            "Carlsen, Magnus — Ding, Liren",
                            "Ta2f3199",
                        )
                        break
            candidates = []
            prev = 0
            for node in game.mainline():
                board.push(node.move)
                score = node.eval()
                if score:
                    value = score.pov(board.turn).score(mate_score=10000)
                    if (
                        board.ply() > 12
                        and value >= 160
                        and (
                            value + prev >= 110
                            or 0 < (score.pov(board.turn).mate() or 0) <= 4
                        )
                    ):
                        candidates.append((value + prev, board.copy(stack=False)))
                    prev = value
            candidates.sort(key=lambda t: t[0], reverse=True)
            for _, b in candidates[:3]:
                result = line(b, 12)
                if not result:
                    continue
                verified = line(b, 16)
                if not verified or verified[0][0] != result[0][0]:
                    continue
                url = game.headers["GameURL"]
                ident = hashlib.sha256((url + str(b.ply())).encode()).hexdigest()[:7]
                players = f"{game.headers['White']} — {game.headers['Black']}"
                add(
                    b,
                    verified[0],
                    0,
                    verified[1],
                    "event",
                    events[event] + " · " + path.name[:4],
                    url,
                    players,
                    "T" + ident,
                )
                break
        print(path.name, len(rows), game_counts, flush=True)

write("classics.json", rows)
featured = next((p for p in rows if p["id"] == "Ta2f3199"), first)
(root / "src/data/first.json").write_text(json.dumps(featured, ensure_ascii=False))
print("Final", len(rows), game_counts, flush=True)
