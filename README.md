![ELLIGATOR / EXHIBIT 002 / ONCE. Count each payment once.](assets/once-banner.jpg)

# ONCE

Can three teams use the same payment without counting it twice?

Each pair of files passes the check. Put all three together and **$50 of invoices remain uncovered**, even though payments and invoices both total $200.

ONCE shows which files conflict and how much is missing. A colleague can check the [424-byte proof](examples/three.audit) offline with a single Python file.

**[Try ONCE in your browser](https://0xelligator.github.io/once/)** · [Read the verifier](verify.py) · [Check the maths](SPEC.md)

Try **1 + 2**, **1 + 3**, **2 + 3**, then **All three**. Choose **Let B use P2**. The gap closes without adding a cent.

To work offline, open [the HTML file](docs/index.html), select **Download raw file** and open the saved copy in your browser.

![Three payment files with a shared $100 limit and $50 left uncovered](assets/three-files.png)

## Where did the $50 go?

Two payments, P1 and P2, carry $100 each. Each invoice in the table is for $50.

| File | Invoices | Permitted payment |
| --- | --- | --- |
| [1](examples/three/A.once) | A | P1 |
| [2](examples/three/B.once) | B | P1 |
| [3](examples/three/C.once) | C and D | P1 for C, P2 for D |

A, B and C need $150 from P1. Any two can share it. The third cannot. P2 still has $50, but only D can use it.

We know exactly how much is short. We cannot say which invoice should go unpaid. Choose **A first** or **A last** to see two equally good allocations.

A repeated payment ID alone tells you very little. [The repaired example](examples/fixed.bundle) still mentions P1 in all three files. The only change in eligibility is that B can now draw from P2 as well. In a real review, that change would need evidence.

## Verify the result in one command

Python 3.10 or later. No package install, API key or network connection.

```sh
python verify.py examples/three.bundle examples/three.audit A
```

```text
Minimal conflicting files: 1, 2, 3
VERIFIED  focus=A  minimum_gap=5000  focus_gap=0..5000  (atomic units)
```

The input uses cents. You can copy [verify.py](verify.py), [the records](examples/three.bundle) and [the audit](examples/three.audit) to a clean machine. The verifier adds up allocations, checks limits and checks the removal of each file. It never runs the optimiser.

**Test a one-cent error.** In a copy of the audit, change `pay B P1 5000` to `pay B P1 4999`. The original book and its fingerprint are untouched. The verifier rejects the missing cent. In the browser, **Inspect proof → Break a plan** tests the opposite error by spending one extra cent.

## Run it on your own files

Use one snapshot of one pool of funds. Use stable credit IDs, distinct claim IDs and explicit links. Start with the [input format](SPEC.md#book). Choose **Open files** for a local review, or run the CLI.

```sh
python audit.py examples/three/A.once examples/three/B.once examples/three/C.once -o review.audit
python verify.py examples/three.bundle review.audit A
```

A bundle is the original files joined in order, byte for byte. The browser can save both files for another reviewer. The output path must be new.

A valid proof can show a shortfall. For an automated check that requires full coverage, use

```sh
python verify.py --json --require-covered examples/fixed.bundle examples/fixed.audit A
```

Exit `0` means verified and covered with this flag. Exit `3` means verified with a gap. Exit `1` means the evidence could not be verified. Treat any nonzero status as a reason to stop and review.

## Other cases

- **[One book](examples/overlap.once)**. Run `python once.py`. Change the focus from B to C and the total gap stays the same, but C is always fully covered.
- **[One bank invoice](examples/field.once)**. Two £882 bank credits name the same £882 invoice. Open **Duplicate → Open the bank records** to review them in the [fictional ledger](ledger/README.md).
- **[One test transfer](examples/sepolia.once)**. [WITNESS](https://github.com/0xelligator/witness) checks a signed receipt against a recorded transfer. Here, two fictional claims each cite the same 0.01 test USDC event from the WITNESS archive. [Reproduce the fixture](TESTING.md#rebuild-the-fixtures).

## What to trust

The certificate proves a statement about supplied records. It is unsigned. Verify it against records obtained independently. A payment with two different IDs can be counted twice. Unsubmitted records remain invisible. The checker cannot establish settlement, fraud, ownership or priority.

Files are limited to one asset, one scope, whole atomic units and divisible payments. A minimal conflict is one group that fails together and fits after any one member is removed. Other conflicts can exist. A passing result says nothing about files outside the supplied set.

Experimental, unaudited. No live banking connection or posting. Keep private records and proofs off public repositories.

[Protocol](SPEC.md) · [Reproduce the checks](TESTING.md) · [Python](audit.py) · [Browser](studio/engine.js)

## License

ONCE is licensed under the [Apache License 2.0](LICENSE). The bundled fonts retain their own licenses in [assets](assets) and [ledger/assets](ledger/assets).

ELLIGATOR / EXHIBIT 002
