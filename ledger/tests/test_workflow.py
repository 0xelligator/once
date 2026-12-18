import copy
import unittest

from fetch import pull
from ledger import load, review


class Test(unittest.TestCase):
    def setUp(self):
        self.data = load("demo")

    def first(self):
        return review(self.data)[0]["rows"]

    def test_population(self):
        files = review(self.data)
        self.assertEqual(len(files), 5)
        self.assertEqual(sum(not r["reason"] for f in files for r in f["rows"]), 16)

    def test_explicit_group(self):
        self.assertEqual(len(self.first()[1]["items"]), 2)
        self.data["bank"][1]["amount"] = "198001"
        self.assertEqual(self.first()[1]["reason"], "Net amount differs")

    def test_fee(self):
        self.assertFalse(self.first()[2]["reason"])
        self.data["payouts"][0]["refunds"] = "0"
        self.assertTrue(self.first()[2]["reason"])

    def test_duplicate(self):
        self.data["bank"].append(copy.copy(self.data["bank"][0]))
        with self.assertRaises(ValueError):
            review(self.data)
        self.data["bank"][-1]["id"] = "NEW"
        self.assertTrue(self.first()[0]["reason"] and self.first()[-1]["reason"])

    def test_ambiguous(self):
        self.assertEqual(len(self.first()[3]["items"]), 2)
        self.assertTrue(self.first()[3]["reason"])

    def test_currency(self):
        self.data["bank"][1]["currency"] = "EUR"
        with self.assertRaises(ValueError):
            review(self.data)

    def test_wrong_date(self):
        self.data["bank"][0]["date"] = "2026-11-11"
        self.assertEqual(self.first()[0]["reason"], "Outside date window")

    def test_tenant(self):
        self.data["bank"][0]["payer"] = "Wrong"
        self.assertTrue(self.first()[0]["reason"])
        self.assertFalse(review(self.data)[1]["rows"][0]["reason"])

    def test_cross_claim(self):
        self.data["bank"][0]["references"] = "INV-104"
        self.assertTrue(self.first()[2]["reason"])

    def test_api_pages(self):
        queries = []

        def get(url, h):
            queries.append(url)
            self.assertTrue(
                url.startswith("https://quickbooks.api.intuit.com/v3/company/123/query?")
            )
            return {
                "QueryResponse": {
                    "Invoice": [
                        dict(
                            Id=str(i),
                            TxnDate="2026-11-02",
                            CurrencyRef=dict(value="GBP"),
                            Balance="10.09",
                            CustomerRef=dict(name="Example"),
                            DocNumber="A" + str(i),
                        )
                        for i in range(100 if len(queries) == 1 else 0)
                    ]
                }
            }

        out = pull("A", "QBO", "123", "dummy", get)
        self.assertEqual((len(out), out[0][4]), (100, 1009))
        self.assertIn("STARTPOSITION+101", queries[-1])

    def test_xero(self):
        def get(url, h):
            self.assertEqual(h["Xero-tenant-id"], "1" * 36)
            self.assertTrue(url.startswith("https://api.xero.com/api.xro/2.0/Invoices?"))
            return dict(
                Invoices=[
                    dict(
                        InvoiceID="x",
                        Date="/Date(1735689600000+0000)/",
                        CurrencyCode="USD",
                        AmountDue="9.99",
                        Contact=dict(Name="A"),
                        InvoiceNumber="B",
                        Type="ACCREC",
                        Status="AUTHORISED",
                    )
                ]
            )

        self.assertEqual(
            pull("X", "Xero", "1" * 36, "dummy", get)[0][2:5], ["2025-01-01", "USD", 999]
        )

    def test_failure(self):
        with self.assertRaises(KeyError):
            pull("A", "QBO", "123", "dummy", lambda u, h: dict(Fault="Denied"))

    def test_duplicate_payout(self):
        self.data["bank"].append(dict(self.data["bank"][2], id="B-X"))
        self.assertTrue(self.first()[2]["reason"])

    def test_missing_bank(self):
        self.data["bank"] = []
        self.assertTrue(review(self.data)[0]["alerts"])
