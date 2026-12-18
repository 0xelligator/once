"""Credit-only exception review. All input amounts are integer minor units."""

import csv
import re
from collections import Counter
from datetime import date
from pathlib import Path

FIELDS = {
    "clients": "client provider currency days",
    "bank": "client id date currency amount payer references payout",
    "invoices": "client id date currency amount payer reference",
    "payouts": "client id date currency amount provider references fees refunds",
}


def load(path):
    data = {}
    for kind, fields in FIELDS.items():
        with (Path(path) / (kind + ".csv")).open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream, strict=True)
            if reader.fieldnames != fields.split():
                raise ValueError(f"{kind}: invalid header")
            data[kind] = list(reader)
    return data


def name(s):
    return " ".join(s.casefold().split())


def references(r):
    return r["references"].split("|") if r["references"] else []


def natural(s):
    if not re.fullmatch("[0-9]{1,14}", s):
        raise ValueError("invalid integer")
    return int(s)


def validate(data):
    clients = {}
    for k, fields in FIELDS.items():
        seen = set()
        for line, r in enumerate(data[k], 2):
            try:
                if set(r) != set(fields.split()) or any(
                    type(s) is not str or len(s) > 400 or s != s.strip() for s in r.values()
                ):
                    raise ValueError("bad fields")
                c = r["client"]
                key = (c, r.get("id", c))
                if key in seen or not all(re.fullmatch("[a-zA-Z0-9_.-]{1,80}", v) for v in key):
                    raise ValueError("duplicate or invalid ID")
                seen.add(key)
                if k == "clients":
                    if (
                        r["currency"] not in ("EUR", "USD", "GBP", "CAD", "AUD")
                        or r["provider"] not in ("QBO", "Xero")
                        or natural(r["days"]) > 90
                    ):
                        raise ValueError("invalid profile")
                    clients[c] = r
                    continue
                if c not in clients or clients[c]["currency"] != r["currency"]:
                    raise ValueError("client or currency mismatch")
                if date.fromisoformat(r["date"]).isoformat() != r["date"] or not natural(
                    r["amount"]
                ):
                    raise ValueError("use positive cents and ISO dates")
                if k == "payouts":
                    if r["provider"] not in ("Stripe", "Shopify") or not references(r):
                        raise ValueError("processor detail required")
                    natural(r["fees"])
                    natural(r["refunds"])
                if k == "invoices" and (
                    not r["payer"] or not r["reference"] or "|" in r["reference"]
                ):
                    raise ValueError("missing or invalid invoice detail")
                if k != "invoices" and any(not x or x.strip() != x for x in references(r)):
                    raise ValueError("invalid reference")
            except (TypeError, ValueError) as e:
                raise ValueError(f"{k} line {line}: {e}") from e
    if not clients:
        raise ValueError("no clients")
    return clients


def review(data):
    clients = validate(data)
    return [review_client(data, client, settings) for client, settings in clients.items()]


def review_client(data, client, settings):
    """Apply the rules to one file. References are local to the client."""

    def rows(k):
        return [r for r in data[k] if r["client"] == client]

    invoices = rows("invoices")
    bank = rows("bank")
    payouts = {p["id"]: p for p in rows("payouts")}
    days = int(settings["days"])
    index = {}
    for i in invoices:
        index.setdefault(i["reference"], []).append(i)
    payout_use = Counter(b["payout"] for b in bank if b["payout"])
    ref_use = Counter(x for b in bank for x in references(b))
    ref_use.update(x for p in payouts.values() for x in references(p))

    def gap(a, b):
        return (date.fromisoformat(a["date"]) - date.fromisoformat(b["date"])).days

    def assess(b):
        p = payouts.get(b["payout"])
        refs = references(p or b)
        linked = [i for x in dict.fromkeys(refs) for i in index.get(x, [])]
        reason = ""
        rule = (
            (p["provider"] + " net")
            if p
            else "Payout"
            if b["payout"]
            else ("Invoice group" if len(refs) > 1 else "Direct")
        )
        if b["payout"] and not p:
            reason = "Missing processor settlement"
        elif p and (b["references"] or payout_use[p["id"]] != 1):
            reason = "Conflicting payout claims"
        elif not refs:
            reason = "No explicit invoice reference"
            # Do not suggest a receipt already claimed by another source.
            linked = [
                i
                for i in invoices
                if not ref_use[i["reference"]]
                and int(i["amount"]) == int(b["amount"])
                and name(i["payer"]) == name(b["payer"])
                and 0 <= gap(b, i) <= days
            ]
        elif any(len(index.get(x, [])) != 1 for x in refs):
            reason = "Unknown or non-unique reference"
        elif any(ref_use[x] != 1 for x in refs):
            reason = "Invoice claimed more than once"
        elif not p and any(name(i["payer"]) != name(b["payer"]) for i in linked):
            reason = "Customer name differs"
        elif any(not 0 <= gap(p or b, i) <= days for i in linked) or (
            p and not 0 <= gap(b, p) <= days
        ):
            reason = "Outside date window"
        elif p and name(b["payer"]) != name(p["provider"]):
            reason = "Processor name differs"
        elif p and int(p["amount"]) != sum(int(i["amount"]) for i in linked):
            reason = "Gross amount differs"
        else:
            net = sum(int(i["amount"]) for i in linked)
            if p:
                net -= int(p["fees"]) + int(p["refunds"])
            if net != int(b["amount"]):
                reason = "Net amount differs"
        return dict(bank=b, items=linked, payout=p, rule=rule, reason=reason)

    results = [assess(b) for b in bank]
    return dict(
        settings=settings,
        rows=results,
        invoices=invoices,
        unused=[p for k, p in payouts.items() if not payout_use[k]],
        alerts=[f"No {what} rows supplied" for what in ("bank", "invoices") if not rows(what)],
    )
