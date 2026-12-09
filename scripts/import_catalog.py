"""Build the static catalog from a Lichess CSV, broadcast archives and Chess Strategy.
Usage: python scripts/import_catalog.py DATA_DIR STOCKFISH
Needs python-chess and zstandard. See README for source links.
"""
import csv
import hashlib
import io
import json
from pathlib import Path
import random
import re
import sys

import chess
import chess.engine
import chess.pgn
import zstandard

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
    rows.append(dict(id=identifier, fen=board.fen(), moves=" ".join(moves), rating=rating,
                     theme=theme, source=source, label=label, url=url, detail=detail))

preferred = ["smotheredMate","backRankMate","sacrifice","fork","pin","skewer","discoveredAttack",
             "deflection","attraction","promotion","trappedPiece","hangingPiece","doubleCheck",
             "intermezzo","clearance","zugzwang","defensiveMove"]
with (inputs / "puzzles.csv").open() as f:
    pool = [r for r in csv.DictReader(f) if int(r["Popularity"]) >= 85 and int(r["NbPlays"]) >= 80
            and int(r["RatingDeviation"]) <= 115 and int(r["Rating"]) <= 2750]
rng.shuffle(pool)
for r in pool:
    if len(rows) == 16000: break
    b = chess.Board(r["FEN"])
    moves = r["Moves"].split()
    b.push_uci(moves.pop(0))
    tags = r["Themes"].split()
    theme = next((t for t in tags if re.fullmatch(r"mateIn[1-5]",t)), next((x for x in preferred if x in tags), "advantage"))
    if theme.startswith("mateIn"): theme = f"mateIn{(len(moves)+1)//2}"
    add(b, moves, int(r["Rating"]), theme, "lichess", "Lichess", r["GameUrl"], "", r["PuzzleId"])
print("Lichess",len(rows),flush=True)
for i in range(0,len(rows),1000):
    write(f"pack-{i//1000}.json",rows[i:i+1000])
first = next(p for p in rows if p["theme"] == "mateIn2" and p["fen"].split()[1] == "w"
             and 1350 < p["rating"] < 1750 and len(chess.Board(p["fen"]).piece_map()) >= 23)
(root/"src/data/first.json").write_text(json.dumps(first,ensure_ascii=False))
rows.clear()

engine = chess.engine.SimpleEngine.popen_uci(sys.argv[2])
engine.configure({"Threads":1,"Hash":32})
def line(board, depth, must_mate=False):
    result = engine.analyse(board,chess.engine.Limit(depth=depth),multipv=2)
    if len(result)!=2: return None
    best,second = [r["score"].pov(board.turn) for r in result]
    mate = best.mate()
    if mate and 0 < mate <= 5 and second.score(mate_score=10000)<best.score(mate_score=10000):
        if second.mate() and 0 < second.mate() <= mate: return None
        moves=result[0]["pv"][:2*mate-1]
        check=board.copy()
        for m in moves: check.push(m)
        if check.is_checkmate(): return [m.uci() for m in moves], f"mateIn{mate}"
    if not must_mate and best.score(mate_score=10000)>180 and best.score(mate_score=10000)-second.score(mate_score=10000)>=140:
        return [result[0]["pv"][0].uci()], "bestMove"
    return None

books=[
 (13,"2q2rk1/1b3ppp/pp6/2p5/2P1N3/PP1Q4/1B3PPP/6K1"),
 (14,"2q1rrk1/1bpn1ppp/pp1p4/1B6/4N3/1P1QR3/PBP2PPP/6K1"),
 (15,"r3qrk1/1pp2ppp/p1np4/3Q4/8/P2B1N2/1PP2PPP/3R2K1")]
for n,fen in books:
    b=chess.Board(fen+" w - - 0 1")
    result=line(b,17)
    if result: add(b,result[0],0,result[1],"book","Х. Р. Капабланка","https://www.gutenberg.org/ebooks/33870",f"Основы шахмат · пример {n}",f"CF{n}")
# Chess Strategy, diagram 8. Follow the book's four opening plies and
# verify the remaining mating attack against the engine's best defence.
b=chess.Board("2b1qr1k/4n1pp/pN6/2R1N3/2Q5/8/P5PP/6K1 w - - 0 1")
for u in ["b6c8","e7c8","c5c8","e8c8"]:
    b.push_uci(u)
result=line(b,17,True)
if result:
    add(b,result[0],0,result[1],"book","Э. Ласкер","https://www.gutenberg.org/ebooks/5614",
        "Шахматная стратегия · диаграмма 8, после 2… Фxc8","EL8")
events={"FIDE World Championship Match 2024":"Матч за мировую корону", "FIDE Candidates 2024":"Турнир претендентов", "FIDE Women's Candidates 2024":"Турнир претенденток","Tata Steel Masters 2024":"Tata Steel Masters","Norway Chess":"Norway Chess","Norway Chess - Women":"Norway Chess Women"}
game_counts={}
for path in sorted(inputs.glob("*.pgn.zst")):
    with path.open("rb") as f:
        with zstandard.ZstdDecompressor().stream_reader(f) as reader:
            raw=reader.read().decode(errors="replace")
    for chunk in re.split(r'(?m)(?=^\[Event ")',raw):
        event=re.match(r'\[Event "([^"]+)"',chunk)
        if not event or event[1] not in events:continue
        event=event[1]
        game=chess.pgn.read_game(io.StringIO(chunk))
        if game.errors or not game.headers.get("GameURL"):continue
        game_counts[event]=game_counts.get(event,0)+1
        board=game.board()
        candidates=[]
        prev=0
        for node in game.mainline():
            board.push(node.move)
            score=node.eval()
            if score:
                value=score.pov(board.turn).score(mate_score=10000)
                if board.ply()>12 and value>=160 and (value+prev>=110 or 0<(score.pov(board.turn).mate() or 0)<=4):
                    candidates.append((value+prev,board.copy(stack=False)))
                prev=value
        candidates.sort(key=lambda t:t[0],reverse=True)
        for _,b in candidates[:3]:
            result=line(b,12)
            if not result:continue
            verified=line(b,16)
            if not verified or verified[0][0]!=result[0][0]:continue
            url=game.headers["GameURL"]; ident=hashlib.sha256((url+str(b.ply())).encode()).hexdigest()[:7]
            players=f'{game.headers["White"]} — {game.headers["Black"]}'
            add(b,verified[0],0,verified[1],"event",events[event]+" · 2024",url,players,"T"+ident)
            break
    write("classics.json",rows)
    print(path.name, len(rows),game_counts,flush=True)
engine.quit()
write("classics.json",rows)
featured=next((p for p in rows if p["id"]=="Ta2f3199"),first)
(root/"src/data/first.json").write_text(json.dumps(featured,ensure_ascii=False))
print("Final",len(rows),game_counts,flush=True)
