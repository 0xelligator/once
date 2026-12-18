"""Independent enumeration of small books. No graph library or test dependencies."""

import random
import unittest
from itertools import product
from pathlib import Path

from verify import parse, verify

from once import solve

ROOT = Path(__file__).resolve().parents[1]
DEMO = (ROOT / "examples/overlap.once").read_bytes()


def encode(cash, due, links):
    rows = ["ONCE/1 trial T 0"] + [f"credit p{i} {n}" for i, n in enumerate(cash)]
    for q, n in enumerate(due):
        rows.append(f"claim q{q} {n}" + "".join(f" p{i}" for i in links[q]))
    return ("\n".join(rows) + "\n").encode()


def brute(cash, due, links):
    # Enumerate feasible allocations on each allowed pair. Keep every residual
    # vector attaining the least total shortfall. No cut or augmenting path.
    edges = [(q, c) for q in range(len(due)) for c in links[q]]
    best = sum(due)
    candidates = set()
    left, need = list(cash), list(due)

    def visit(i):
        nonlocal best
        if i == len(edges):
            n = sum(need)
            if n < best:
                candidates.clear()
                best = n
            if n == best:
                candidates.add(tuple(need))
            return
        q, c = edges[i]
        for amount in range(min(left[c], need[q]) + 1):
            left[c] -= amount
            need[q] -= amount
            visit(i + 1)
            need[q] += amount
            left[c] += amount

    visit(0)
    return [(best, min(x), max(x)) for x in zip(*candidates, strict=True)]


class Oracle(unittest.TestCase):
    def compare(self, cash, due, links):
        raw = encode(cash, due, links)
        for q, expected in enumerate(brute(cash, due, links)):
            target = f"q{q}"
            actual = verify(raw, solve(raw, target), target)
            self.assertEqual(actual, (target, *expected), raw)

    def test_all_2_by_2(self):
        for a, b, c, d in product(range(1, 4), repeat=4):
            for mask in range(16):
                self.compare(
                    [a, b],
                    [c, d],
                    [[i for i in range(2) if mask & (1 << (q * 2 + i))] for q in range(2)],
                )

    def test_all_3_by_3_unit_graphs(self):
        for mask in range(512):
            self.compare(
                [1] * 3,
                [1] * 3,
                [[i for i in range(3) if mask & (1 << (q * 3 + i))] for q in range(3)],
            )

    def test_seeded_mixed(self):
        rng = random.Random(402)
        for _ in range(192):
            self.compare(
                [rng.randint(1, 4) for _ in range(3)],
                [rng.randint(1, 4) for _ in range(3)],
                [[i for i in range(3) if rng.random() < 0.58] for _ in range(3)],
            )


class Boundaries(unittest.TestCase):
    def test_source_reference(self):
        for example in (ROOT / "examples").glob("*.once"):
            file = example.with_suffix(".proof")
            raw = example.read_bytes()
            proof = file.read_bytes()
            target, *_ = verify(raw, proof)
            self.assertEqual(proof, solve(raw, target))

    def test_both_endpoints(self):
        self.assertEqual(verify(DEMO, solve(DEMO, "B")), ("B", 4000, 0, 4000))
        self.assertEqual(verify(DEMO, solve(DEMO, "C")), ("C", 4000, 0, 0))

    def test_other_claim_has_a_forced_gap(self):
        raw = (ROOT / "examples/forced.once").read_bytes()
        proof = solve(raw, "B")
        self.assertEqual(verify(raw, proof, "B"), ("B", 8000, 2000, 6000))
        self.assertIn(b"others C\n", proof)
        # Keep the header and both real allocations. A verifier still has to
        # reject a false account of why B cannot be short by more than 6000.
        with self.assertRaisesRegex(ValueError, "upper endpoint"):
            verify(raw, proof.replace(b"others C\n", b"others\n"), "B")

    def test_very_large(self):
        n = 2**256 - 1
        raw = encode([n], [n, n], [[0], [0]])
        self.assertEqual(verify(raw, solve(raw)), ("q0", n, 0, n))

    def test_no_credit(self):
        raw = encode([], [312], [[]])
        self.assertEqual(verify(raw, solve(raw)), ("q0", 312, 312, 312))

    def test_forgeries(self):
        proof = solve(DEMO, "B")
        for a, b in [
            (b"4000 0 4000", b"0 0 0"),
            (b"bound A B", b"bound A"),
            (b"low A P1 4000", b"low A P1 4001"),
            (b"high B P1 2000", b"high B P2 2000"),
            (b"others\n", b"others B\n"),
            (b"high C P2 6000\n", b""),
            (b"bound A B", b"bound A B B"),
            (b"4000 0 4000", b"4000 0 3999"),
        ]:
            changed = proof.replace(a, b)
            self.assertNotEqual(proof, changed)
            with self.assertRaises(ValueError):
                verify(DEMO, changed, "B")
        with self.assertRaises(ValueError):
            verify(DEMO, proof + b"low A P1 1\n")

    def test_binding(self):
        proof = solve(DEMO, "B")
        for a, b in [
            (b"batch-17", b"batch-18"),
            (b"USD", b"EUR"),
            (b"10000", b"10001"),
            (b"B 6000 P1", b"B 6000 P1 P2"),
        ]:
            with self.assertRaisesRegex(ValueError, "fingerprint"):
                verify(DEMO.replace(a, b), proof)
        with self.assertRaisesRegex(ValueError, "focus"):
            verify(DEMO, proof, "A")

    def test_parser(self):
        for bad in [
            b"",
            DEMO[:-1],
            DEMO.replace(b"\n", b"\r\n"),
            DEMO + b"claim A 4\n",
            DEMO + b"claim P1 4\n",
            DEMO + b"claim Z 03\n",
            DEMO + b"claim Z 3 P3\n",
            DEMO + b"claim Z 3 P1 P1\n",
            DEMO + b"claim Z -4\n",
            DEMO + b"claim Z 2.5\n",
            DEMO + b"claim Z 0\n",
            DEMO + b"claim Z 3  P1\n",
            DEMO + b"claim Z 3\x00\n",
            DEMO + b"claim Z " + b"9" * 79 + b"\n",
        ]:
            with self.assertRaises(ValueError):
                parse(bad)

    def test_long_reverse_path(self):
        k = 256
        raw = encode([1] * k, [1] * k, [[i, i + 1] for i in range(k - 1)] + [[0]])
        self.assertEqual(verify(raw, solve(raw)), ("q0", 0, 0, 0))

    def test_input_limits(self):
        with self.assertRaises(ValueError):
            parse(encode([1] * 257, [1], [[0]]))
        with self.assertRaises(ValueError):
            parse(encode([1] * 100, [1] * 100, [range(100)] * 100))
