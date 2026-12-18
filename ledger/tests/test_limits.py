import json
import shutil
import tempfile
import unittest
from pathlib import Path

from build import generate
from ledger import load, review


class Limits(unittest.TestCase):
    def test_revision_requires_a_matching_amount(self):
        data = load("demo")

        def case():
            return review(data)[2]["rows"][2]

        self.assertEqual("Net amount differs", case()["reason"])
        data["payouts"][2]["fees"] = "4299"
        self.assertEqual("Net amount differs", case()["reason"])
        data["payouts"][2]["fees"] = "4300"
        self.assertEqual("", case()["reason"])
        data["payouts"][2]["fees"] = "4301"
        self.assertEqual("Net amount differs", case()["reason"])

    def test_non_demo_isolated(self):
        with tempfile.TemporaryDirectory() as working:
            folder = Path(working) / "client"
            shutil.copytree("demo", folder)
            text = generate(folder)
            d = json.JSONDecoder().raw_decode(text.split("const data=", 1)[1])[0]
            self.assertFalse(d["synthetic"])
            self.assertEqual({}, d["revisions"])

    def test_duplicate_reference_in_group(self):
        data = load("demo")
        data["bank"][1]["references"] = "INV-102|INV-102"
        data["bank"][1]["amount"] = "146000"
        self.assertEqual("Invoice claimed more than once", review(data)[0]["rows"][1]["reason"])

    def test_overdue(self):
        data = load("demo")
        data["clients"][0]["days"] = "1"
        self.assertEqual("Outside date window", review(data)[0]["rows"][0]["reason"])

    def test_invalid_minor_unit(self):
        data = load("demo")
        data["invoices"][0]["amount"] = "2.45"
        with self.assertRaises(ValueError):
            review(data)

    def test_orphan(self):
        data = load("demo")
        data["bank"][2]["payout"] = "wrong"
        a = review(data)[0]
        self.assertEqual("Missing processor settlement", a["rows"][2]["reason"])
        self.assertEqual("PO-4108", a["unused"][0]["id"])
