"""Read piece placements from the numbered ASCII diagrams in Chess Strategy."""

import re


def diagrams(text):
    lines = text.splitlines()
    known = set()
    for i, line in enumerate(lines):
        match = re.fullmatch(
            r"\s*(?:Diag\.|Diagram)\s*(\d+)\.?\s*", line, re.IGNORECASE
        )
        if not match:
            continue
        n = int(match[1])
        if n in known:
            continue
        ranks = {}
        for row in lines[max(0, i - 23) : i]:
            rank = re.fullmatch(r"\s*([1-8])\s*\|(.+)\|\s*", row)
            if not rank:
                continue
            cells = [c.strip() for c in rank[2].split("|")]
            if len(cells) != 8 or any(
                c and not re.fullmatch(r"[\^#](K|Q|R|B|Kt|P)", c) for c in cells
            ):
                continue
            symbols = [
                c[1:].replace("Kt", "N").lower()
                if c.startswith("#")
                else c[1:].replace("Kt", "N")
                if c
                else "1"
                for c in cells
            ]
            ranks[int(rank[1])] = re.sub(
                r"1+", lambda m: str(len(m[0])), "".join(symbols)
            )
        if len(ranks) != 8:
            continue
        fen = "/".join(ranks[r] for r in range(8, 0, -1))
        if fen.count("K") == fen.count("k") == 1:
            known.add(n)
            yield n, fen
