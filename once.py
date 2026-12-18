"""Produce a checkable total shortfall and a sharp shortfall range for one claim."""

import argparse
import sys
from collections import deque
from pathlib import Path

from verify import parse, read, require, verify


class Arc:
    __slots__ = ("back", "dst", "left")

    def __init__(self, dst, capacity):
        self.dst = dst
        self.left = capacity


class Network:
    """Residual graph with a source gate per claim. At most 514 vertices."""

    def __init__(self, book):
        self.source, self.sink = 0, 1
        self.adj = {k: [] for k in [0, 1, *book.claims, *book.credits]}
        self.upper = sum(book.claims.values()) + 1
        self.gates, self.routes = {}, {}
        for q in book.claims:
            self.gates[q] = self.add(self.source, q, 0)
            for c in sorted(book.links[q]):
                self.routes[q, c] = self.add(q, c, self.upper)
        for c, capacity in book.credits.items():
            self.add(c, self.sink, capacity)

    def add(self, u, v, capacity):
        edge, reverse = Arc(v, capacity), Arc(u, 0)
        edge.back, reverse.back = reverse, edge
        self.adj[u].append(edge)
        self.adj[v].append(reverse)
        return edge

    def augment(self):
        """Dinic blocking flows. Return the final source side of the residual cut."""
        while True:
            level = {self.source: 0}
            queue = deque([self.source])
            while queue:
                u = queue.popleft()
                for edge in self.adj[u]:
                    if edge.left and edge.dst not in level:
                        level[edge.dst] = level[u] + 1
                        queue.append(edge.dst)
            if self.sink not in level:
                return level.keys()
            self.block(level)

    def block(self, level):
        cursor = dict.fromkeys(level, 0)

        def send(u, limit):
            if u == self.sink:
                return limit
            while cursor[u] < len(self.adj[u]):
                edge = self.adj[u][cursor[u]]
                if edge.left and level.get(edge.dst) == level[u] + 1:
                    amount = send(edge.dst, min(limit, edge.left))
                    if amount:
                        edge.left -= amount
                        edge.back.left += amount
                        return amount
                cursor[u] += 1
            return 0

        while send(self.source, self.upper):
            pass

    def plan(self, label):
        return [
            f"{label} {q} {c} {arc.back.left}"
            for (q, c), arc in self.routes.items()
            if arc.back.left
        ]


def solve(raw, target=None):
    book = parse(raw)
    if target is None:
        target = next(iter(book.claims))
    require(target in book.claims, "unknown focus claim")

    # Open one group of source arcs, saturate, then add the rest. A simple
    # augmenting path never returns to the source, so no earlier claim loses
    # coverage. Its outgoing allocation may change on reverse arcs.
    def phased(first):
        net = Network(book)
        for q, n in book.claims.items():
            if (q == target) == first:
                net.gates[q].left = n
        early = net.augment()
        for q, n in book.claims.items():
            if (q == target) != first:
                net.gates[q].left = n
        final = net.augment()
        return net, early, final

    best, _, full_cut = phased(True)
    worst, other_cut, _ = phased(False)
    total = sum(a.left for a in best.gates.values())
    low, high = best.gates[target].left, worst.gates[target].left

    def subset(label, reachable):
        return " ".join([label] + [q for q in book.claims if q in reachable])

    rows = [
        f"ONCE-PROOF/1 {book.digest} {target} {total} {low} {high}",
        subset("bound", full_cut),
        subset("others", other_cut),
        *best.plan("low"),
        *worst.plan("high"),
    ]
    proof = ("\n".join(rows) + "\n").encode("ascii")
    verify(raw, proof, target)
    return proof


def display(book, n):
    unit = 10**book.scale
    whole, part = divmod(n, unit)
    return f"{whole}.{part:0{book.scale}d}" if book.scale else str(whole)


def demo():
    raw = read(Path(__file__).with_name("examples") / "overlap.once")
    book = parse(raw)
    proof = solve(raw, "B")
    who, gap, low, high = verify(raw, proof, "B")
    print(f"ONCE / {book.scope} / {book.asset}")
    print(f"Credit total       {display(book, sum(book.credits.values()))}")
    print(f"Claim total        {display(book, sum(book.claims.values()))}")
    print(f"Minimum shortfall   {display(book, gap)}")
    print(f"Uncovered on {who}       {display(book, low)} to {display(book, high)}")
    print("Both endpoint allocations verified.")
    try:
        verify(raw.replace(b"10000", b"10001", 1), proof)
    except ValueError as exc:
        print(f"Changed one cent   REJECT  {exc}")
        return
    raise RuntimeError("modified data accepted")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("book", nargs="?", help="book path (omit for the offline example)")
    parser.add_argument("claim", nargs="?", help="focus claim, defaults to first in the book")
    parser.add_argument("-o", "--output", help="new proof file, defaults to standard output")
    args = parser.parse_args()
    if args.book is None:
        if args.output:
            parser.error("supply a book to write a proof")
        return demo()
    proof = solve(read(args.book), args.claim)
    if args.output:
        with open(args.output, "xb") as f:
            f.write(proof)
    else:
        sys.stdout.buffer.write(proof)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as exc:
        sys.exit(f"ERROR  {exc}")
