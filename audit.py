"""Find one irreducible conflict across same-scope ONCE books. Offline, read-only."""

import argparse
import hashlib
import sys
from pathlib import Path

from once import display, solve
from verify import LIMIT, combine, parse, read, require, unpack, verify_audit


def audit(raw, focus=None):
    books, owners, merged = unpack(raw)
    full = solve(merged, focus)
    prefix = ["ONCE-AUDIT/1 " + hashlib.sha256(raw).hexdigest()]
    # Remove a book if the rest still fail. Retain each successful removal
    # plan. Restricting that plan to a smaller set can only free capacity.
    current = full.decode("ascii").splitlines()
    core = list(range(1, len(books) + 1))
    plans = {}
    if int(current[0].split()[3]):
        for i in core.copy():
            rest = [j for j in core if j != i]
            if not rest:
                plans[i] = []
                break
            candidate = solve(combine([books[j - 1] for j in rest])).decode("ascii").splitlines()
            if int(candidate[0].split()[3]):
                core, current = rest, candidate
            else:
                plans[i] = [row.split()[1:] for row in candidate if row.startswith("low ")]
        prefix.append(" ".join(["conflict", *current[1].split()[1:]]))
        for i in core:
            prefix.append(f"omit {i}")
            for q, c, n in plans[i]:
                if owners[q] in core:
                    prefix.append(f"pay {q} {c} {n}")
    else:
        prefix.append("conflict")
    out = ("\n".join(prefix) + "\n").encode("ascii") + full
    verify_audit(raw, out, focus)
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="*", help="one bundle or 2 to 16 books in order")
    parser.add_argument("-q", "--focus", help="focus claim for the combined shortfall")
    parser.add_argument("-o", "--output", help="new audit file, otherwise show the result")
    args = parser.parse_args()
    require(len(args.files) <= 16, "at most 16 files")
    if len(args.files) > 1:
        parts = []
        size = 0
        for path in args.files:
            chunk = read(path)
            size += len(chunk)
            require(size <= LIMIT, "bundle exceeds 1 MiB")
            parse(chunk)
            parts.append(chunk)
        raw = b"".join(parts)
    else:
        raw = read(args.files[0] if args.files else Path(__file__).parent / "examples/three.bundle")
    proof = audit(raw, args.focus)
    (target, gap, low, high), core = verify_audit(raw, proof, args.focus)
    if args.output:
        with open(args.output, "xb") as f:
            f.write(proof)
    b = parse(unpack(raw)[2])
    print(f"Minimum shortfall   {display(b, gap)} {b.asset}")
    print(f"Uncovered on {target}      {display(b, low)} to {display(b, high)}")
    if core:
        print("Minimal conflicting files   " + ", ".join(map(str, core)))
        print("Remove any one of these files and the others in this set fit.")
    else:
        print("All claims fit together.")
    print(f"Verified locally    {len(proof)} bytes")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as exc:
        sys.exit(f"ERROR  {exc}")
