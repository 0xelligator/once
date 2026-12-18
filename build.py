"""Reproducibly bundle offline files. No downloads or build dependencies."""

import argparse
import base64
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STUDIO = ROOT / "studio"
ASSETS = ROOT / "assets"


def b64(data):
    return base64.b64encode(data).decode("ascii")


def make():
    # Keep the optional ledger in its own interpreter / module namespace.
    child = subprocess.check_output(
        [
            sys.executable,
            "-B",
            "-c",
            (
                "import build,sys;sys.stdout.buffer.write(build.generate('demo',"
                "timestamp='2026-12-18T00:00:00+00:00').encode('utf-8'))"
            ),
        ],
        cwd=ROOT / "ledger",
    )
    stamp = re.search(rb"script-src 'sha256-([^']+)'", child)[1].decode()
    data = {
        p.stem: p.read_bytes().decode("ascii") for p in sorted((ROOT / "examples").glob("*.once"))
    }
    data.update(
        {
            p.stem: p.read_bytes().decode("ascii")
            for p in sorted((ROOT / "examples").glob("*.bundle"))
        }
    )
    css = (STUDIO / "style.css").read_text(encoding="utf-8")
    for key, name in [
        ("ITALIC", "source-serif-4-italic"),
        ("REGULAR", "source-serif-4-400"),
        ("BOLD", "source-serif-4-700"),
        ("MONO", "ibm-plex-mono-400"),
    ]:
        css = css.replace(f"__{key}__", b64((ASSETS / (name + ".woff2")).read_bytes()))
    licenses = "\n".join(
        p.read_text(encoding="utf-8") for p in sorted(ASSETS.glob("*-LICENSE.txt"))
    )
    js = "\n".join((STUDIO / n).read_text(encoding="utf-8") for n in ("engine.js", "app.js"))
    js = js.replace("__LEDGER__", b64(child)).replace(
        "__EXAMPLES__", json.dumps(data).replace("<", r"\u003c")
    )
    page = (STUDIO / "index.in").read_text(encoding="utf-8")
    page = page.replace("__HASH__", b64(hashlib.sha256(js.encode()).digest())).replace(
        "__LEDGER_HASH__", stamp
    )
    page = (
        page.replace("__STYLE__", css)
        .replace("__NOTICES__", licenses.replace("--", "- -"))
        .replace("__SCRIPT__", js)
    )
    return page.encode("utf-8"), child


if __name__ == "__main__":
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("--check", action="store_true", help="fail on stale generated HTML")
    args = arg.parse_args()
    page, child = make()
    for path, data in [(ROOT / "docs/index.html", page), (ROOT / "ledger/ONCE-Ledger.html", child)]:
        if args.check:
            if not path.exists() or path.read_bytes() != data:
                sys.exit("Out of date: " + path.name)
        else:
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(data)
        print(hashlib.sha256(data).hexdigest(), path.relative_to(ROOT))
