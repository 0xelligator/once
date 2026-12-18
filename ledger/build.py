"""Offline generator. Python 3.10+ standard library."""

import argparse
import base64
import csv
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from ledger import load, review

ROOT = Path(__file__).parent.resolve()


def encode(x):
    return json.dumps(x, separators=(",", ":"), sort_keys=True, ensure_ascii=True).replace(
        "<", r"\u003c"
    )


def digest(b):
    return base64.b64encode(hashlib.sha256(b).digest()).decode()


def generate(folder, *, timestamp=None):
    folder = Path(folder).resolve()
    data = load(folder)
    demo = folder == ROOT / "demo"
    files = review(data)
    revisions = {}
    if demo:
        with (folder / "revised-payouts.csv").open(encoding="utf-8-sig", newline="") as f:
            alt = dict(data, payouts=list(csv.DictReader(f, strict=True)))
        changed = review(alt)
        for before, after in zip(files, changed, strict=True):
            for a, b in zip(before["rows"], after["rows"], strict=True):
                if a != b:
                    pid = a["bank"]["client"] + "/" + a["bank"]["id"]
                    if (
                        pid != "Linden/B103"
                        or a["reason"] != "Net amount differs"
                        or b["reason"]
                        or a["payout"] | {"fees": "4300"} != b["payout"]
                        or a["payout"]["fees"] != "4200"
                    ):
                        raise ValueError("Unexpected demonstration revision")
                    revisions[pid] = b
        if len(revisions) != 1:
            raise ValueError("Missing revision")
    payload = dict(files=files, revisions=revisions, synthetic=demo, version=3)
    payload["key"] = hashlib.sha256(encode(payload).encode()).hexdigest()
    payload["run"] = timestamp or datetime.now(timezone.utc).isoformat(timespec="seconds")

    def read(name):
        return (ROOT / name).read_text(encoding="utf8")

    css = read("style.css")
    for w in ("400", "500", "600", "700"):
        css = css.replace(
            "__" + w + "__",
            base64.b64encode((ROOT / f"assets/Plex{w}.woff2").read_bytes()).decode(),
        )
    js = read("app.js").replace("__DATA__", encode(payload))
    license_text = read("assets/OFL.txt").replace("--", "- -")
    return (
        read("index.in")
        .replace("__LICENSE__", license_text)
        .replace("__STYLE__", css)
        .replace("__HASH__", digest(js.encode()))
        .replace("__APP__", js)
    )


if __name__ == "__main__":
    arg = argparse.ArgumentParser()
    arg.add_argument("folder", nargs="?", default="demo")
    arg.add_argument("output", nargs="?", default="ONCE-Ledger.html")
    a = arg.parse_args()
    try:
        if not a.output.endswith(".html"):
            raise ValueError("Choose an HTML output file")
        page = generate(a.folder)
        with open(a.output, "x", encoding="utf8", newline="") as out:
            out.write(page)
    except Exception as e:
        raise SystemExit("ALERT / Report not generated. " + str(e)) from e
