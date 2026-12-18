"""ONCE/1 verifier. Standalone, standard library only. No graph optimizer."""

import argparse
import json
import hashlib
import re
import sys
from dataclasses import dataclass
from pathlib import Path

LIMIT = 1 << 20
ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,95}")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    with Path(path).open("rb") as f:
        data = f.read(LIMIT + 1)
    require(len(data) <= LIMIT, "file exceeds 1 MiB")
    return data


def lines(raw):
    require(
        0 < len(raw) <= LIMIT and raw.endswith(b"\n"), "expected LF-terminated file, at most 1 MiB"
    )
    require(re.fullmatch(rb"[\x20-\x7e\n]+", raw), "expected printable ASCII and LF only")
    for pos, line in enumerate(raw[:-1].decode("ascii").split("\n"), 1):
        require(
            line and line == line.strip() and "  " not in line, f"invalid spacing at line {pos}"
        )
        yield line.split(" ")


def number(s, allow_zero=False):
    if allow_zero and s == "0":
        return 0
    require(re.fullmatch(r"[1-9][0-9]{0,80}", s), "invalid unsigned integer")
    return int(s)


@dataclass
class Book:
    digest: str
    scope: str
    asset: str
    scale: int
    credits: dict
    claims: dict
    links: dict


def parse(raw):
    rows = lines(raw)
    head = next(rows)
    require(len(head) == 4 and head[0] == "ONCE/1", "invalid book header")
    _, scope, asset, scale = head
    require(ID.fullmatch(scope) and ID.fullmatch(asset), "invalid scope or asset")
    require(number(scale, True) <= 18, "invalid asset precision")
    credits, claims, links = {}, {}, {}
    edges = 0
    for row in rows:
        require(len(row) >= 3, "incomplete entry")
        kind, key, amount, *refs = row
        require(
            ID.fullmatch(key) and key not in credits and key not in claims, "bad or repeated ID"
        )
        require(len(amount) <= 78, "amount exceeds 78 digits")
        if kind == "credit":
            require(not claims and not refs, "credits must come first and have no links")
            credits[key] = number(amount)
        else:
            require(kind == "claim", "unknown entry")
            require(
                len(set(refs)) == len(refs) and all(c in credits for c in refs),
                "unknown or repeated link",
            )
            claims[key] = number(amount)
            links[key] = set(refs)
            edges += len(refs)
        require(len(credits) <= 256 and len(claims) <= 256 and edges <= 8192, "book limit exceeded")
    require(claims, "no claims")
    return Book(hashlib.sha256(raw).hexdigest(), scope, asset, int(scale), credits, claims, links)


def bound(book, row, tag, excluded=None):
    """Shortage forced by the named claims, using the full neighborhood from the book."""
    require(row and row[0] == tag, f"missing {tag} line")
    ids = row[1:]
    require(len(set(ids)) == len(ids) and excluded not in ids, "invalid bound set")
    require(all(i in book.claims for i in ids), "unknown claim in bound")
    neighbors = set()
    for i in ids:
        neighbors.update(book.links[i])
    return sum(book.claims[i] for i in ids) - sum(book.credits[c] for c in neighbors)


def verify(raw, proof, focus=None):
    book = parse(raw)
    rows = lines(proof)
    head = next(rows)
    require(len(head) == 6 and head[0] == "ONCE-PROOF/1", "invalid proof header")
    _, digest, target, total, low, high = head
    require(digest == book.digest, "book fingerprint differs")
    require(target in book.claims and focus in (None, target), "wrong focus claim")
    total, low, high = [number(n, True) for n in (total, low, high)]
    require(0 <= low <= high <= total, "invalid shortage interval")
    require(bound(book, next(rows, []), "bound") == total, "shortfall bound differs")
    others = bound(book, next(rows, []), "others", target)
    require(others == total - high, "upper endpoint lacks a bound for the other claims")
    supply = sum(book.credits[c] for c in book.links[target])
    require(low == max(0, book.claims[target] - supply), "lower endpoint differs")

    # Each endpoint needs a complete, feasible allocation attaining both its own
    # value and the claimed optimum. No optimization or reliance on edge order.
    remaining = {side: (book.credits.copy(), book.claims.copy()) for side in ("low", "high")}
    seen = set()
    for row in rows:
        require(len(row) == 4, "invalid allocation")
        side, claim, credit, n = row
        require(side in remaining and credit in book.links.get(claim, ()), "ineligible allocation")
        key = (side, claim, credit)
        require(key not in seen, "duplicate allocation")
        seen.add(key)
        amount = number(n)
        cash, due = remaining[side]
        cash[credit] -= amount
        due[claim] -= amount
        require(cash[credit] >= 0 and due[claim] >= 0, "credit reused or claim overfilled")
    for side, endpoint in (("low", low), ("high", high)):
        due = remaining[side][1]
        require(
            sum(due.values()) == total and due[target] == endpoint, f"{side} plan misses its bound"
        )
    return target, total, low, high


def unpack(raw):
    """Files are concatenated verbatim. Each claim belongs to exactly one file."""
    require(0 < len(raw) <= LIMIT, "invalid bundle size")
    parts = re.split(rb"(?m)(?=^ONCE/1 )", raw, maxsplit=17)
    require(not parts[0] and 3 <= len(parts) <= 17, "expected 2 to 16 books")
    books = [parse(data) for data in parts[1:]]
    first = books[0]
    amounts, owners = {}, {}
    for i, b in enumerate(books, 1):
        require(
            (b.scope, b.asset, b.scale) == (first.scope, first.asset, first.scale),
            "scope, asset or scale differs",
        )
        for c, n in b.credits.items():
            require(amounts.setdefault(c, n) == n, "credit amount differs")
        for q in b.claims:
            require(q not in owners, "repeated claim across books")
            owners[q] = i
    merged = combine(books)
    parse(merged)  # Apply joint limits and reject cross-kind collisions.
    return books, owners, merged


def combine(books):
    first = books[0]
    out = [f"ONCE/1 {first.scope} {first.asset} {first.scale}"]
    cash = {c: n for b in books for c, n in b.credits.items()}
    out.extend(f"credit {c} {n}" for c, n in cash.items())
    for b in books:
        for q, n in b.claims.items():
            out.append(" ".join(["claim", q, str(n), *sorted(b.links[q])]))
    return ("\n".join(out) + "\n").encode("ascii")


def verify_audit(raw, certificate, focus=None):
    """Check a full optimum and one inclusion-minimal failing set of files."""
    books, owners, merged = unpack(raw)
    require(0 < len(certificate) <= LIMIT, "invalid audit size")
    prefix, sep, body = certificate.partition(b"\nONCE-PROOF/1 ")
    require(sep, "missing joint proof")
    result = verify(merged, sep[1:] + body, focus)
    b = parse(merged)
    rows = lines(prefix + b"\n")
    require(
        next(rows) == ["ONCE-AUDIT/1", hashlib.sha256(raw).hexdigest()],
        "bundle fingerprint differs",
    )
    subset = next(rows, [])
    deficit = bound(b, subset, "conflict")
    core = sorted({owners[q] for q in subset[1:]})
    require(
        (result[1] > 0 and deficit > 0) or (not result[1] and not core),
        "missing or spurious conflict",
    )
    row = next(rows, None)
    for skip in core:
        require(row == ["omit", str(skip)], "missing or misplaced omission")
        due = {q: n for q, n in b.claims.items() if owners[q] in core and owners[q] != skip}
        cash = b.credits.copy()
        seen = set()
        row = next(rows, None)
        while row and row[0] == "pay":
            require(len(row) == 4, "bad omission allocation")
            _, q, c, value = row
            require(
                q in due and c in b.links[q] and (q, c) not in seen,
                "ineligible or repeated omission allocation",
            )
            seen.add((q, c))
            n = number(value)
            due[q] -= n
            cash[c] -= n
            require(due[q] >= 0 and cash[c] >= 0, "omission overspends")
            row = next(rows, None)
        require(not any(due.values()), "omission leaves unpaid claims")
    require(row is None, "unexpected audit rows")
    return result, core


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("records", help="trusted book or concatenated bundle")
    parser.add_argument("evidence", help="proof or joint audit")
    parser.add_argument("claim", nargs="?", help="expected claim ID")
    parser.add_argument(
        "--json", action="store_true", help="machine-readable output, amounts as decimal strings"
    )
    parser.add_argument(
        "--require-covered",
        action="store_true",
        help="exit 3 if a valid certificate proves a shortfall",
    )
    args = parser.parse_args()
    try:
        raw, proof = read(args.records), read(args.evidence)
        joint = proof.startswith(b"ONCE-AUDIT/1 ")
        if joint:
            result, core = verify_audit(raw, proof, args.claim)
        else:
            result = verify(raw, proof, args.claim)
            core = None
    except (ValueError, OSError) as exc:
        if args.json:
            print(json.dumps({"verified": False, "error": str(exc)}))
        else:
            print(f"REJECT  {exc}", file=sys.stderr)
        return 1
    target, gap, low, high = result
    if args.json:
        _, scope, asset, scale = raw.split(b"\n", 1)[0].decode("ascii").split()
        print(
            json.dumps(
                dict(
                    verified=True,
                    covered=not gap,
                    scope=scope,
                    asset=asset,
                    scale=int(scale),
                    focus=target,
                    minimum_gap=str(gap),
                    focus_gap=[str(low), str(high)],
                    conflict_files=core,
                    input_sha256=hashlib.sha256(raw).hexdigest(),
                    evidence_sha256=hashlib.sha256(proof).hexdigest(),
                ),
                sort_keys=True,
            )
        )
    else:
        if joint:
            print("Minimal conflicting files:", ", ".join(map(str, core)) or "none")
        print(
            f"VERIFIED  focus={target}  minimum_gap={gap}  focus_gap={low}..{high}  (atomic units)"
        )
    return 3 if args.require_covered and gap else 0


if __name__ == "__main__":
    sys.exit(main())
