"""Independent matching oracle and adversarial checks for joint audits."""

import unittest
from itertools import permutations
from pathlib import Path

from audit import audit
from verify import unpack, verify_audit

EX = Path(__file__).resolve().parents[1] / "examples"
RAW = (EX / "three.bundle").read_bytes()
PROOF = (EX / "three.audit").read_bytes()


def one(q, amount=1, capacity=2):
    return f"ONCE/1 pool USD 2\ncredit X {capacity}\nclaim {q} {amount} X\n".encode()


class Joint(unittest.TestCase):
    def test_examples(self):
        self.assertEqual(RAW, b"".join((EX / f"three/{i}.once").read_bytes() for i in "ABC"))
        self.assertEqual(len(PROOF), 424)
        self.assertEqual(audit(RAW), PROOF)
        self.assertEqual(verify_audit(RAW, PROOF, "A"), (("A", 5000, 0, 5000), [1, 2, 3]))
        fixed = (EX / "fixed.bundle").read_bytes()
        self.assertEqual(audit(fixed), (EX / "fixed.audit").read_bytes())
        self.assertEqual(verify_audit(fixed, audit(fixed)), (("A", 0, 0, 0), []))

    def test_every_proper_subset_of_sixteen_files_fits(self):
        raw = b"".join(one(f"q{i}", capacity=15) for i in range(16))
        (_, gap, _, _), core = verify_audit(raw, audit(raw))
        self.assertEqual((gap, core), (1, list(range(1, 17))))

    def test_strip_noise(self):
        noise = b"ONCE/1 pool USD 2\ncredit Y 1\nclaim safe 1 Y\n"
        raw = one("A") + noise + one("B") + one("C")
        self.assertEqual(verify_audit(raw, audit(raw))[1], [1, 3, 4])

    def test_global_gap_can_exceed_local_conflict(self):
        raw = one("Q", 6) + b"ONCE/1 pool USD 2\nclaim unpaid 2\n"
        result, core = verify_audit(raw, audit(raw))
        self.assertEqual(result[1], 6)
        self.assertEqual(core, [2])

    def test_reject_inconsistent_books(self):
        for other in (
            one("Q"),
            one("B", capacity=3),
            one("B").replace(b"pool", b"other"),
            one("B").replace(b"USD", b"EUR"),
            one("B").replace(b"USD 2", b"USD 3"),
            b"ONCE/1 pool USD 2\nclaim X 2\n",
        ):
            with self.assertRaises(ValueError):
                unpack(one("Q") + other)
        for data in (b"", one("Q"), b"x\n" + RAW, RAW * 6, b"x" * 1048577):
            with self.assertRaises(ValueError):
                unpack(data)

    def test_certificate_mutations(self):
        for old, new in [
            (b"conflict A B C", b"conflict A B"),
            (b"conflict A B C", b"conflict A A B C"),
            (b"omit 1", b"omit 2"),
            (b"pay B P1 5000", b"pay A P1 5000"),
            (b"pay B P1 5000", b"pay B P1 4999"),
            (b"pay B P1 5000", b"pay B P1 5001"),
            (b"pay D P2 5000", b"pay D P1 5000"),
            (b"pay B P1 5000", b"pay B P1 1\npay B P1 4999"),
            (b"omit 3\n", b""),
            (b"ONCE-AUDIT/1 ", b"ONCE-AUDIT/1 a"),
            (b"bound A B C", b"bound A B"),
            (b"high C P1 5000", b"high C P1 5001"),
        ]:
            modified = PROOF.replace(old, new, 1)
            self.assertNotEqual(modified, PROOF)
            with self.assertRaises(ValueError):
                verify_audit(RAW, modified)
        with self.assertRaises(ValueError):
            verify_audit(RAW, PROOF, "B")

    def test_original_boundaries_are_bound(self):
        # Same joint graph, but move claim D into a different input file.
        moved = RAW.replace(b"claim D 5000 P2\n", b"").replace(
            b"claim B 5000 P1\n", b"credit P2 10000\nclaim B 5000 P1\nclaim D 5000 P2\n"
        )
        with self.assertRaises(ValueError):
            verify_audit(moved, PROOF)
        # Redundant declarations can leave the entire merged book unchanged.
        alternate = RAW.replace(b"claim A", b"credit P2 10000\nclaim A")
        self.assertEqual(unpack(RAW)[2], unpack(alternate)[2])
        with self.assertRaisesRegex(ValueError, "bundle fingerprint"):
            verify_audit(alternate, PROOF)

    def test_all_three_by_three_unit_graphs_as_three_files(self):
        # A partial matching extends to a permutation if ineligible pairs
        # are allowed to score zero. No flow algorithm is used for this check.
        for mask in range(512):
            choices = {i: [j for j in range(3) if mask & (1 << (3 * i + j))] for i in range(3)}

            def missing(indices, choices=choices):
                return min(
                    sum(j not in choices[i] for i, j in zip(indices, perm, strict=True))
                    for perm in permutations(range(3), len(indices))
                )

            header = "ONCE/1 pool T 0\ncredit X0 1\ncredit X1 1\ncredit X2 1\n"
            raw = "".join(
                header + f"claim q{i} 1" + "".join(f" X{j}" for j in choices[i]) + "\n"
                for i in range(3)
            ).encode()
            result, core = verify_audit(raw, audit(raw))
            self.assertEqual(result[1], missing(range(3)))
            subset = [i - 1 for i in core]
            if result[1]:
                self.assertGreater(missing(subset), 0)
                for drop in subset:
                    self.assertEqual(missing([i for i in subset if i != drop]), 0)
            else:
                self.assertFalse(subset)


class Gate(unittest.TestCase):
    def test_exit_codes_in_isolation(self):
        import json
        import shutil
        import tempfile
        import sys
        import subprocess

        with tempfile.TemporaryDirectory() as work:
            standalone = Path(work) / "verify.py"
            shutil.copyfile(EX.parent / "verify.py", standalone)
            for bundle, proof, code, covered in [
                ("three", "three", 3, False),
                ("fixed", "fixed", 0, True),
                ("fixed", "three", 1, None),
            ]:
                result = subprocess.run(
                    [
                        sys.executable,
                        "-I",
                        "-B",
                        str(standalone),
                        "--require-covered",
                        "--json",
                        str(EX / (bundle + ".bundle")),
                        str(EX / (proof + ".audit")),
                        "A",
                    ],
                    capture_output=True,
                    check=False,
                    cwd=work,
                )
                self.assertEqual(result.returncode, code, result.stderr)
                item = json.loads(result.stdout)
                self.assertEqual(item["verified"], code != 1)
                self.assertIs(item.get("covered"), covered)
                if code == 3:
                    self.assertEqual(item["conflict_files"], [1, 2, 3])
                    self.assertEqual(item["minimum_gap"], "5000")
