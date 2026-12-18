import unittest
from pathlib import Path

from tools.ledger_case import derive, load
from tools.witness_example import derive as replay

ROOT = Path(__file__).resolve().parents[1]


class Bridges(unittest.TestCase):
    def setUp(self):
        self.data = load(ROOT / "ledger/demo")

    def test_from_ledger(self):
        raw = derive(self.data, "Field", "INV-106")
        self.assertEqual(raw, (ROOT / "examples/field.once").read_bytes())

    def test_ledger_reference_overlap(self):
        self.data["payouts"][1]["references"] += "|INV-106"
        with self.assertRaises(ValueError):
            derive(self.data, "Field", "INV-106")

    def test_ambiguous_or_mixed(self):
        with self.assertRaises(ValueError):
            derive(self.data, "Aster", "INV-106")
        with self.assertRaises(ValueError):
            derive(self.data, "Aster", "INV-102")

    def test_unpinned_witness_data(self):
        with self.assertRaisesRegex(ValueError, "original WITNESS"):
            replay(b"wrong input")
