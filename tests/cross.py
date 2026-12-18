"""Cross-check browser code and Python on deterministic books in both directions."""

import json
import random
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from test_once import encode
from verify import verify, verify_audit
from audit import audit

from once import solve


ROOT = Path(__file__).resolve().parents[1]


def cases():
    for path in sorted((ROOT / "examples").glob("*.once")):
        raw = path.read_bytes()
        proof = path.with_suffix(".proof").read_bytes()
        yield raw, verify(raw, proof)[0]
    rng = random.Random(147)
    for i in range(250):
        size = rng.randint(1, 14)
        k = rng.randint(1, 12)
        scale = 10 ** (i % 59)
        ns = [rng.randint(1, 500) * scale + rng.randint(0, 9) for _ in range(k + size)]
        links = [[j for j in range(k) if rng.random() < 0.48] for _ in range(size)]
        yield encode(ns[:k], ns[k:], links), f"q{rng.randrange(size)}"


def bundles():
    for name in ("three", "fixed"):
        yield (ROOT / f"examples/{name}.bundle").read_bytes(), "A"
    rng = random.Random(510)
    for t in range(254):
        count = rng.randint(2, 9)
        credits = [rng.randint(2, 80) for _ in range(rng.randint(1, 8))]
        scale = 10 ** (t % 33)
        lines = []
        for i in range(count):
            lines.append("ONCE/1 trial T 2")
            subset = rng.sample(range(len(credits)), rng.randint(1, len(credits)))
            for c in subset:
                lines.append(f"credit c{c} {credits[c] * scale}")
            for j in range(rng.randint(1, 3)):
                links = "".join(f" c{c}" for c in subset if rng.random() < 0.78)
                lines.append(f"claim q{i}.{j} {rng.randint(1, 30) * scale}{links}")
        yield ("\n".join(lines) + "\n").encode(), f"q{rng.randrange(count)}.0"


JS = r"""
const engine=require('./studio/engine.js');
const {webcrypto}=require('node:crypto');
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const fs=require('node:fs');
(async()=>{
  const answers=[];
  for(const [text,focus,python] of JSON.parse(fs.readFileSync(0,'utf8'))){
    const book=await engine.open(text);
    engine.check(book,python,focus);
    const js=engine.audit(book,focus);
    engine.check(book,js,focus);
    answers.push(js);
  }
  process.stdout.write(JSON.stringify(answers));
})().catch(err=>{console.error(err);process.exit(1)});
"""

if __name__ == "__main__":
    tests = [(raw.decode(), q, solve(raw, q).decode()) for raw, q in cases()]
    n = len(tests)
    tests.extend((raw.decode(), q, audit(raw, q).decode()) for raw, q in bundles())
    result = subprocess.run(
        ["node", "-e", JS],
        input=json.dumps(tests),
        text=True,
        cwd=ROOT,
        check=True,
        stdout=subprocess.PIPE,
    )
    for (text, target, computed), received in zip(tests, json.loads(result.stdout), strict=True):
        check = verify_audit if computed.startswith("ONCE-AUDIT/") else verify
        check(text.encode(), received.encode(), target)
        if computed != received:
            raise RuntimeError(f"non-reproducible certificate for {target}")
    print(
        f"{n} books and {len(tests) - n} bundles: both implementations verified each other and emitted identical proof bytes."
    )
