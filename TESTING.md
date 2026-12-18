# Reproduce the results

Use Python 3.10 or later from the repository root. The CLI, verifier, build and unit tests need only the standard library. The browser implementation uses BigInt and Web Crypto. The cross-check also needs Node.js. The development run used Python 3.12 and Node.js 24.

```sh
python -B build.py --check
python -B -m unittest discover -s tests -v
python -B tests/cross.py
(cd ledger && python -B -m unittest discover -s tests -v)
```

Run `python -B build.py` to regenerate the two standalone HTML files. This replaces `docs/index.html` and `ledger/ONCE-Ledger.html`. The sample ledger in this build always uses a fixed synthetic timestamp of 2026-12-18 00:00 UTC. No network request is part of the build.

## Expected answers

Each file in [examples](examples) has a corresponding proof. All values below are atomic units.

| Book | Focus | Minimum gap | Focus gap | What to check |
| --- | --- | ---: | ---: | --- |
| overlap | B | 4000 | 0 to 4000 | Equal totals hide a shared limit |
| released | B | 0 | 0 | One extra eligibility link closes the gap |
| reroute | A | 0 | 0 | A previous assignment has to move |
| forced | B | 8000 | 2000 to 6000 | Another claim must take part of the gap |
| field | B104 | 88200 | 0 to 88200 | One invoice balance shared by two credits |
| sepolia | demo-2 | 10000 | 0 to 10000 | One recorded test event cited twice |

## Checks that do not use the solver as an oracle

[The enumeration test](tests/test_once.py) tries every feasible integer allocation for each small input. It keeps all the allocations with the smallest total gap and compares their extreme uncovered amounts with the solver for every claim.

- 1,296 two-by-two books cover all 16 link patterns and amounts 1 through 3 for each of the four records.
- 512 three-by-three books cover every link pattern with unit amounts.
- 192 additional three-by-three books use a fixed seed and amounts 1 through 4.

That is 2,000 books and 4,704 focus queries. The remaining tests include a 256-claim rerouting chain, a 256-bit amount, an empty credit set, altered bounds, repeated IDs and changed inputs. Passing finite tests leaves open the possibility of implementation errors.

[The cross-check](tests/cross.py) runs the Python code and the actual JavaScript engine on the six examples and 250 generated books. Each implementation verifies the other’s proof. The test also compares the bytes produced by the two solvers.

## Negative control

Try the supplied proof against the book with an extra link.

```sh
python verify.py examples/released.once examples/overlap.proof B
```

Expect a nonzero exit and `REJECT  book fingerprint differs`. To change only the proof, open the HTML, choose **Inspect proof**, then **Break a plan**. The browser adds enough to the first allocation to overspend one credit by exactly one atomic unit. It checks the altered copy and keeps the original proof.

## Rebuild the fixtures

The ledger fixture takes a single invoice and the direct bank credits citing it. The adapter checks the client, payer, date window and unique invoice reference. It rejects mixed references and processor settlements involving that invoice.

```sh
python tools/ledger_case.py ledger/demo Field INV-106 | cmp - examples/field.once
```

To reproduce the test-chain example, download the [original WITNESS challenge archive](https://github.com/0xelligator/witness/releases/download/v0.5.1/WITNESS-challenge-7742902699.zip) separately. It is optional. Its expected SHA-256 is

```text
778ca26950be208180ae76adde6bdf2e695f9a9788a0619ccf6762f87c3e4d9c
```

```sh
python tools/witness_example.py WITNESS-challenge-7742902699.zip | cmp - examples/sepolia.once
```

The adapter checks the digest and reads `WITNESS-challenge/run/chain-read.json` inside the ZIP. It selects the recorded token transfer and uses its chain ID, transaction hash, log index and amount. It adds two fictional claims. It never executes archive code, contacts a node or revalidates the receipt signature. The digest identifies a particular archive, with no assurance about the chain itself.

## Optional browser tests

Use a Python environment with Playwright and its Chromium runtime. Set `CHROMIUM` to a compatible executable if needed.

```sh
python -B tests/browser.py
(cd ledger && python -B tests/browser.py)
```

Both suites run in fresh offline contexts. They exercise imports, exported files, rejection paths, mobile layouts, the synthetic ledger and its local history. The tests fail on unexpected network requests. Invoice API responses in the ledger tests are simulated.

## Fonts

[Source Serif 4](assets/source-serif-4-LICENSE.txt), [IBM Plex Mono](assets/ibm-plex-mono-LICENSE.txt) and [IBM Plex Sans](ledger/assets/OFL.txt) are bundled with their notices. The standalone pages embed the font files and notices.

## Joint audit and release checks

The GitHub workflow runs this check. Run from the repository root with Bash, Python 3.10+ and Node.js 24.

```sh
bash scripts/check.sh
```

For the additional offline browser suites, install Playwright 1.62.0 and Chromium in a test environment, then run `bash scripts/check.sh --browser`. The workflow installs these test tools on a clean runner. The app itself requires no installation. GitHub Actions uses read-only repository permissions and has no deployment step. Branch protection and required review are repository settings outside this archive.


The [joint audit tests](tests/test_audit.py) evaluate all 512 unit-capacity eligibility graphs with three credits and three claims, split across three files. They use independent permutation enumeration to check the total gap and the feasibility of each removal. A separate 16-file example forces all files into the conflict. Other tests change file boundaries, duplicate identifiers, capacities, focus, omission plans and scope. The verifier also runs in an isolated interpreter with no other project modules available.

The cross-language test includes 256 additional bundles, two fixed and 254 generated. It checks every certificate in both languages and compares bytes. The browser test imports the three separate files, tries every pair, verifies the downloaded bundle and audit against the fixtures, then changes a cent in one omission plan.

```sh
cat examples/three/A.once examples/three/B.once examples/three/C.once | cmp - examples/three.bundle
python audit.py
python verify.py examples/three.bundle examples/three.audit A
python verify.py --require-covered examples/fixed.bundle examples/fixed.audit A
```

The following two commands are expected to fail with exit 3 and exit 1 respectively.

```sh
python verify.py --require-covered examples/three.bundle examples/three.audit A
python verify.py examples/fixed.bundle examples/three.audit A
```
