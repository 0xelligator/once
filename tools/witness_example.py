"""Derive one test credit from a pinned, unexecuted WITNESS ZIP. Both claims are invented."""

import hashlib
import io
import json
import sys
import zipfile
from pathlib import Path

PIN = "778ca26950be208180ae76adde6bdf2e695f9a9788a0619ccf6762f87c3e4d9c"
TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"


def derive(raw):
    if hashlib.sha256(raw).hexdigest() != PIN:
        raise ValueError("expected the original WITNESS challenge 7742902699 ZIP")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        records = json.loads(z.read("WITNESS-challenge/run/chain-read.json"))
    (event,) = [
        e
        for e in records["logs"]
        if e["topics"][0] == TRANSFER and e["address"] == records["token"] and e["removed"] is False
    ]
    reference = f"{records['chain_id']}:{event['transactionHash']}:{int(event['logIndex'], 16)}"
    n = int(event["data"], 16)
    return (
        f"ONCE/1 challenge-7742902699 test-USDC 6\ncredit {reference} {n}\n"
        f"claim demo-1 {n} {reference}\nclaim demo-2 {n} {reference}\n"
    ).encode("ascii")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python tools/witness_example.py WITNESS-challenge-7742902699.zip")
    try:
        with Path(sys.argv[1]).open("rb") as f:
            sys.stdout.buffer.write(derive(f.read(1 << 20)))
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
