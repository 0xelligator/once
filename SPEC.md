# ONCE/1

A book is one snapshot, one scope and one asset. A credit supplies a limited amount. Each claim names the credits it may draw from. Amounts are divisible down to one atomic unit.

For a chosen claim `q`, the output consists of three integers.

| Symbol | Meaning |
| --- | --- |
| `D` | Least possible sum of all uncovered amounts |
| `L` | Least amount left on `q` among allocations with total shortfall `D` |
| `H` | Greatest amount left on `q` among those same allocations |

An allocation assigns a nonnegative integer to each allowed claim-credit pair. A credit can supply at most its capacity. A claim can receive at most its demand. A claim’s uncovered amount is its demand minus what it receives.

## A proof you can check by addition

For any set of claims `S`, take the **union** of the credits those claims can use. Call this set `N(S)`. Count each credit once, even if every claim in `S` names it.

```text
deficit(S) = sum of demands in S − sum of capacities in N(S)
```

Every allocation leaves at least `deficit(S)` uncovered on those claims. The empty set gives zero. The verifier reconstructs each neighborhood from the original book.

1. **Total.** The `bound` set has deficit `D`. No allocation can do better. Each supplied plan leaves exactly `D` uncovered, so the bound is sharp.
2. **Lower endpoint.** Even if `q` took everything available to it, at least `max(0, deficit({q}))` would remain. This number must equal `L`. The `low` plan reaches it.
3. **Upper endpoint.** The `others` set excludes `q` and has deficit `D − H`. At least that much of any optimal shortfall must fall outside `q`. This leaves at most `H` on `q`. The `high` plan reaches it.

Both plans must be feasible. They are alternatives and start from separate copies of the original balances. The check works for a zero shortfall, an empty neighborhood and a claim whose two endpoints coincide. The verifier accepts any valid pair of plans. It never needs the solver’s search history.

In [overlap.proof](examples/overlap.proof), `bound A B` forces 4000 cents. The empty `others` line gives zero. In the first plan A receives 4000 and B receives 6000. In the second A receives 8000 and B receives 2000. Both plans give C its full 6000.

[forced.proof](examples/forced.proof) needs both set lines. A and B need 16000 cents from P1, which holds 10000. C needs 12000 from P2, which holds 10000. The total shortfall is 8000. B alone must go short by at least 2000, and C must also go short by at least 2000. That caps B’s shortfall at 6000. The plans reach both endpoints.

## How to produce the plans

The implementation uses a standard flow network with integer capacities.

| Edge | Capacity |
| --- | --- |
| Source → claim | Claim demand |
| Claim → eligible credit | Sum of all demands plus one |
| Credit → sink | Available amount |

The large middle capacity keeps every eligibility edge out of a minimum cut. When no augmenting path remains, the source-reachable claims give a set whose deficit equals the unfilled demand. In the residual graph, every neighbor of a reachable claim is reachable. A reachable credit has no unused capacity to the sink. Any claim sending a positive amount to that credit is reachable via its reverse edge. The reachable claims therefore absorb precisely the capacity of their neighborhood. Every other claim is fully covered.

Run the network twice. Each run first opens only a subset of source edges, maximizes the flow, then opens the rest and continues **on the same residual graph**.

- Open `q` first. It receives as much as its neighborhood allows. An augmenting path never returns to the source, so no later augmentation can lower that amount. This gives `low`. Save the final cut as `bound`.
- Open every claim except `q` first. Save the resulting cut as `others`. The claims already open have received the maximum total possible without `q`. Further augmentations can reroute them but cannot reduce their coverage or increase their combined total. The rest of the optimal coverage must go to `q`. This gives `high`.

[reroute.once](examples/reroute.once) shows why the second phase needs reverse edges. A may use X or Y. B can only use X. Even if A used X first, moving A to Y can free X for B.

Both solvers use Dinic’s algorithm. The network has at most 514 vertices and 8,704 forward edges. The verifier’s work is linear in the encoded book, its links and the proof, with bounded integer sizes and expected constant-time dictionary operations. This is an application of standard [flow and cut arguments](https://ocw.mit.edu/courses/18-310-principles-of-discrete-applied-mathematics-fall-2013/3235079dd74eb61e56f41ea2bb595d64_MIT18_310F13_Ch9.pdf).

## Encoding

Each file is at most 1 MiB (1,048,576 bytes). Use printable ASCII, one space between tokens and LF after every line including the last. No tabs, comments, blank lines, CR, byte order mark or surrounding spaces. IDs are case sensitive and match `[A-Za-z0-9][A-Za-z0-9._:-]{0,95}`. All integers use decimal digits without leading zeros. Zero is written `0` only where permitted.

### Book

```text
ONCE/1 <scope> <asset> <scale>
credit <id> <amount>
claim <id> <amount> [<credit-id> ...]
```

Scope and asset follow the ID grammar. Scale is 0 through 18. An amount of 100 at scale 2 denotes 1.00. The scale affects display only. Each credit and claim amount is positive and has at most 78 digits.

List zero to 256 credits, then one to 256 claims. Record IDs must be unique across both kinds. Links refer to previously declared credits and must be distinct within a claim. A claim with no links is entirely uncovered. A book may contain up to 8,192 links.

### Proof

```text
ONCE-PROOF/1 <sha256> <q> <D> <L> <H>
bound [<claim-id> ...]
others [<claim-id> ...]
low <claim-id> <credit-id> <amount>
high <claim-id> <credit-id> <amount>
```

`sha256` is the lowercase 64-digit hexadecimal SHA-256 of the **exact book bytes**, including the final LF. `q` names a claim. `D`, `L` and `H` are nonnegative integers of at most 81 digits, with `L ≤ H ≤ D`. The two set lines are mandatory. Each contains distinct claim IDs. The second set excludes `q`.

After those lines, list only positive allocations. Each row has an allowed pair and a positive integer of at most 81 digits. A pair may appear once per plan. Missing entries mean zero. The rows may be interleaved. An entirely empty plan has no rows. Feasibility limits each accepted allocation to its original capacities.

The two bundled producers emit claims in file order and eligible credit IDs in ascending ASCII order. Reordering the book changes its fingerprint even if the resulting problem is equivalent.

## Trust assumptions

Obtain the original book independently. Pass the expected claim to `verify.py` when it matters. If omitted, the CLI reports the claim named by the proof. The browser checks the selected focus. Neither implementation authenticates the person supplying a file. Anyone can replace a book and generate a valid proof for the replacement.

Keep a stable ID for each underlying event in a scope. A transaction ID alone may contain several events. The test fixture uses chain ID, transaction hash and log index. Source identity, chain finality, authorization, bank balances and the choice of eligible links must be checked elsewhere.

This model permits partial coverage. It does not enforce whole-invoice matching, time priority, individual edge caps, refunds, currency conversion or uniqueness across snapshots. A mathematically possible reallocation may be impermissible in the underlying records. Treat any new link as a separate hypothesis.

## ONCE-AUDIT/1

### Joining books

A `.bundle` is 2 to 16 complete `ONCE/1` files concatenated in caller order. Each file ends with LF. The header starts a new file, numbered from 1. The entire bundle, its merged book and the audit must each fit in 1 MiB. The merged book also obeys all single-book limits.

1. Parse each file separately. Scope, asset and scale must agree exactly. Every eligible credit must be declared in that file.
2. Keep a credit once, in first occurrence order. Reject conflicting amounts. A shared ID denotes the same limited resource.
3. Keep all claims in input order. Reject duplicate claims, even with identical content. Reject a claim ID used as a credit anywhere. Sort eligible credit IDs by ASCII value.
4. Serialize the merged book in the single-book format. Keep each claim’s original file number separately.

A book can be verified on its own or as part of the batch. Its own hash is insufficient to identify the batch. The outer fingerprint covers the unmodified concatenation, including file boundaries and redundant credit declarations. The inner fingerprint covers the deterministic merged book.

### Wire format

```text
ONCE-AUDIT/1 <sha256-of-original-bundle>
conflict [<claim-id> ...]
omit <file-number>
pay <claim-id> <credit-id> <positive-amount>
ONCE-PROOF/1 ...
```

The last section is an entire ordinary proof over the merged book, beginning with its header. Check this proof independently, including the expected focus if given. The full-batch result and the smaller conflicting group answer different questions.

If the full gap is zero, the `conflict` line has no arguments and no omission sections are allowed. Otherwise its distinct claim IDs must have positive deficit. Let `K` be the distinct original file numbers owning those claims. The named claims alone force a shortage in `K`. That shortage need not equal the full gap.

For every member of `K`, in ascending order, require one `omit` line followed by zero or more `pay` rows. Start with fresh capacities each time. The plan must cover **every claim** from every remaining file in `K`, including claims absent from the conflict line. No row may involve an outside or omitted claim, a repeated pair, an ineligible link, an overfilled claim or an overspent credit. For a singleton conflict the sole omission has an empty plan. The credit table of the full batch is safe to reuse here because every link already names a credit local to its own file.

### Why these checks suffice

Every proper subset of `K` leaves out at least one file `i`. Its claims are a subset of those covered in the plan for `omit i`. Delete the extra allocations from that plan. No capacity can be exceeded and every retained claim still has its original links. This proves feasibility for **all** proper subsets using only `|K|` plans.

The producer begins with all files. In input order, it removes a file if the remaining group still fails. Otherwise it saves the feasible plan for the remainder. Later removals can only reduce the claims that plan needs to cover. At the end it restricts saved plans to surviving files. A positive deficit in the final group must involve every surviving file, or removing a missing file would have left a conflict. The search needs at most one full solve plus one trial per file.

The result is inclusion-minimal. A smaller or different conflict may exist elsewhere. Reordering the inputs can change which conflict is returned. The verifier accepts any group satisfying the conditions. Removing a file is a diagnostic test and does not authorize discarding an obligation.

### Operational result

`verify.py` exits 0 for valid evidence, even when it proves a shortage. Add `--require-covered` to make a positive verified gap exit 3. Invalid input or rejected evidence exits 1. Command syntax errors exit 2. A downstream process that needs coverage should proceed only on exit 0 with this flag, after validating the source records and intended scope.

`--json` reports `verified`, `covered`, `scope`, `asset`, `scale`, `focus`, `minimum_gap`, `focus_gap`, `conflict_files` and both exact input and evidence hashes on success. Monetary integers are decimal strings. Conflict files are one-based indices, an empty list for a passing bundle, or null for a single book. Invalid evidence produces `verified=false` and an error. No authenticity or completeness is inferred.
