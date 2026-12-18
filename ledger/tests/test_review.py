"""Financial edge cases that can be missed by a happy-path demonstration."""

import unittest

from fetch import pull
from ledger import load, review


class Receipts(unittest.TestCase):
    def setUp(self):
        self.data = load("demo")

    def test_reserved_invoices_are_not_suggested(self):
        credit = self.data["bank"][0]
        self.data["bank"].append(dict(credit, id="B887", references=""))
        rows = review(self.data)[0]["rows"]
        self.assertEqual(rows[0]["reason"], "")
        self.assertEqual(rows[-1]["items"], [])
        self.assertEqual(rows[-1]["reason"], "No explicit invoice reference")

    def test_one_invoice_cannot_show_twice(self):
        self.data["bank"][1]["references"] = "INV-102|INV-102"
        row = review(self.data)[0]["rows"][1]
        self.assertEqual(len(row["items"]), 1)
        self.assertEqual(row["reason"], "Invoice claimed more than once")

    def test_processor_and_gross_exceptions(self):
        bank = self.data["bank"][2]
        bank["payer"] = "Shopify"
        self.assertEqual(review(self.data)[0]["rows"][2]["reason"], "Processor name differs")
        bank["payer"] = "Stripe"
        self.data["payouts"][0].update(amount="160100", fees="4300")
        self.assertEqual(review(self.data)[0]["rows"][2]["reason"], "Gross amount differs")

    def test_equal_totals_do_not_override_ambiguous_ref(self):
        self.data["invoices"].append(dict(self.data["invoices"][0], id="NEW"))
        row = review(self.data)[0]["rows"][0]
        self.assertEqual(row["reason"], "Unknown or non-unique reference")

    def test_repeated_credit_is_held_even_if_equation_balances(self):
        self.data["bank"].append(dict(self.data["bank"][0], id="B900"))
        rows = review(self.data)[0]["rows"]
        self.assertEqual(
            [r["reason"] for r in (rows[0], rows[-1])], ["Invoice claimed more than once"] * 2
        )

    def test_no_double_allocation_across_any_suggested_match(self):
        for file in review(self.data):
            ids = [i["id"] for r in file["rows"] if not r["reason"] for i in r["items"]]
            self.assertEqual(len(ids), len(set(ids)))

    def test_out_of_order_settlement(self):
        self.data["payouts"][0]["date"] = "2026-11-26"
        self.assertEqual(review(self.data)[0]["rows"][2]["reason"], "Outside date window")

    def test_partial_api_error_cannot_look_like_last_page(self):
        def fake(url, headers):
            if "STARTPOSITION+101" in url:
                return {"QueryResponse": {"totalCount": 110}}
            return {
                "QueryResponse": {
                    "Invoice": [
                        dict(
                            Id=str(i),
                            TxnDate="2026-11-22",
                            CustomerRef=dict(name="Example"),
                            CurrencyRef=dict(value="GBP"),
                            Balance="12.34",
                            DocNumber="A" + str(i),
                        )
                        for i in range(100)
                    ]
                }
            }

        with self.assertRaises(ValueError):
            pull("A", "QBO", "123", "demo", fake)

    def test_partial_xero_page(self):
        def fake(url, headers):
            return {"Invoices": [], "pagination": {"page": 1, "pageCount": 2, "itemCount": 192}}

        with self.assertRaises(ValueError):
            pull("A", "Xero", "1" * 36, "demo", fake)

    def test_qbo_full_page_count_never_truncates(self):
        def fake(url, headers):
            batch = range(100, 103) if "STARTPOSITION+101" in url else range(100)
            return {
                "QueryResponse": {
                    "Invoice": [
                        dict(
                            Id=str(i),
                            TxnDate="2026-11-22",
                            CustomerRef=dict(name="Example"),
                            CurrencyRef=dict(value="GBP"),
                            Balance="12.34",
                            DocNumber="A" + str(i),
                        )
                        for i in batch
                    ],
                    "totalCount": len(batch),
                }
            }

        self.assertEqual(len(pull("A", "QBO", "123", "demo", fake)), 103)
