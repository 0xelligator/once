"""Make one ONCE book from an invoice and the direct credits citing it."""

import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ledger.ledger import load, name, references, validate
from verify import ID, parse, require


def derive(data, client, ref):
    settings = validate(data).get(client)
    require(settings and ID.fullmatch(ref), "unknown client or unsupported invoice ID")
    items = [i for i in data["invoices"] if i["client"] == client and i["reference"] == ref]
    require(len(items) == 1, "expected a unique invoice")
    invoice = items[0]
    require(
        not any(p["client"] == client and ref in references(p) for p in data["payouts"]),
        "processor settlement overlaps this invoice",
    )
    lines = [f"ONCE/1 {client} {settings['currency']} 2", f"credit {ref} {int(invoice['amount'])}"]
    for row in data["bank"]:
        if row["client"] != client or ref not in references(row):
            continue
        require(
            not row["payout"] and references(row) == [ref],
            "mixed or grouped credit in selected case",
        )
        lag = (date.fromisoformat(row["date"]) - date.fromisoformat(invoice["date"])).days
        require(0 <= lag <= int(settings["days"]), "date outside selected window")
        require(name(row["payer"]) == name(invoice["payer"]), "payer differs")
        lines.append(f"claim {row['id']} {int(row['amount'])} {ref}")
    require(len(lines) > 2, "no direct credits cite this invoice")
    raw = ("\n".join(lines) + "\n").encode("ascii")
    parse(raw)
    return raw


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("usage: python tools/ledger_case.py FOLDER CLIENT INVOICE_REFERENCE")
    try:
        sys.stdout.buffer.write(derive(load(sys.argv[1]), *sys.argv[2:]))
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
