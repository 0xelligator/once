"""Read-only adapter for open receivables. Token acquisition is out of scope."""

import csv
import json
import os
import re
import sys
from datetime import date, datetime, timezone
from decimal import Decimal
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from ledger import FIELDS


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(url, headers):
    with build_opener(NoRedirect).open(Request(url, headers=headers), timeout=20) as response:
        return json.load(response, parse_float=Decimal)


def day(s):
    if s.startswith("/Date("):
        return (
            datetime.fromtimestamp(
                int(re.fullmatch(r"/Date\((\d+)(?:[+-]\d+)?\)/", s)[1]) / 1000, timezone.utc
            )
            .date()
            .isoformat()
        )
    return date.fromisoformat(s[:10]).isoformat()


def pull(client, provider, tenant, token, get=request):
    if not token or not re.fullmatch("[A-Za-z0-9_.-]+", client):
        raise ValueError("invalid settings")
    headers = {"Authorization": "Bearer " + token, "Accept": "application/json"}
    if provider == "QBO" and re.fullmatch("[0-9]+", tenant):
        url = "https://quickbooks.api.intuit.com/v3/company/" + tenant + "/query?"
    elif provider == "Xero" and re.fullmatch("[0-9a-fA-F-]{36}", tenant):
        url = "https://api.xero.com/api.xro/2.0/Invoices?"
        headers["Xero-tenant-id"] = tenant
    else:
        raise ValueError("invalid company")
    seen = set()
    out = []
    expected = None
    for page in range(1, 501):
        if provider == "QBO":
            query = (
                "select * from Invoice where Balance > '0' STARTPOSITION "
                + str(1 + 100 * (page - 1))
                + " MAXRESULTS 100"
            )
            res = get(url + urlencode({"query": query}), headers)
            result = res["QueryResponse"]
            rows = result.get("Invoice", [])
            count = result.get("totalCount")
            if "Fault" in res or (
                rows and int(result.get("startPosition", len(seen) + 1)) != len(seen) + 1
            ):
                raise ValueError("inconsistent query response")
        else:
            params = {
                "where": 'Type=="ACCREC" AND Status=="AUTHORISED"',
                "page": page,
                "pageSize": 100,
            }
            result = get(url + urlencode(params), headers)
            rows = result["Invoices"]
            paging = result.get("pagination", {})
            count = paging.get("itemCount")
            if int(paging.get("page", page)) != page or result.get("Status", "OK") != "OK":
                raise ValueError("inconsistent page")
            if len(rows) < 100 and int(paging.get("pageCount", page)) > page:
                raise ValueError("incomplete page")
        if count is not None:
            if provider == "Xero" and expected is not None and expected != int(count):
                raise ValueError("invoice count changed during read")
            # Some QBO responses describe only this page. Never use a full
            # page's totalCount to decide that all open items were fetched.
            expected = max(expected or 0, int(count))
        if type(rows) is not list:
            raise ValueError("shape")
        for r in rows:
            if provider == "QBO":
                rec = (
                    r["Id"],
                    r["TxnDate"],
                    r["CurrencyRef"]["value"],
                    r["Balance"],
                    r["CustomerRef"]["name"],
                    r["DocNumber"],
                )
            else:
                if r["Type"] != "ACCREC" or r["Status"] != "AUTHORISED":
                    raise ValueError("unexpected invoice")
                rec = (
                    r["InvoiceID"],
                    r["Date"],
                    r["CurrencyCode"],
                    r["AmountDue"],
                    r["Contact"]["Name"],
                    r["InvoiceNumber"],
                )
            key, when, cur, amount, payer, ref = rec
            if key in seen:
                raise ValueError("duplicate page or invoice")
            seen.add(key)
            cents = Decimal(str(amount)) * 100
            if cents < 0 or cents != int(cents):
                raise ValueError("amount")
            if cents:
                out.append([client, key, day(when), cur, int(cents), payer, ref])
        # Some responses omit totals. When supplied, verify them before returning
        # any rows, including when a full page is followed by an empty one.
        if len(rows) < 100 or (provider == "Xero" and len(seen) == expected):
            if expected is not None and (
                expected > len(seen) or (provider == "Xero" and expected != len(seen))
            ):
                raise ValueError("incomplete invoice snapshot")
            return out
    raise ValueError("pagination limit")


if __name__ == "__main__":
    try:
        _, client, provider, tenant = sys.argv
        data = pull(client, provider, tenant, os.environ["ACCOUNTING_ACCESS_TOKEN"])
        if not data:
            raise ValueError("empty snapshot")
        wr = csv.writer(sys.stdout)
        wr.writerow(FIELDS["invoices"].split())
        wr.writerows(data)
    except Exception as e:
        sys.exit(
            "ALERT / Invoice pull failed. Check consent, company, permissions and response. "
            + type(e).__name__
        )
