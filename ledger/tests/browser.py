"""Offline acceptance checks. Requires Playwright and a Chromium runtime."""

import csv
import io
import json
import os
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
file = (ROOT / "ONCE-Ledger.html").as_uri()
if not __debug__:
    raise RuntimeError("Run without -O")

with sync_playwright() as pw, tempfile.TemporaryDirectory() as work:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    p = browser.new_page(viewport={"width": 1440, "height": 877}, offline=True)
    errors = []
    requests = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith(("http:", "https:")) else None,
    )
    p.set_default_timeout(3000)
    p.goto(file)

    def click(q):
        if q.startswith("[data-client=") and not p.locator(q + ":visible").count():
            p.click("#clientLabel")
        p.locator(q + ":visible").first.click()

    def act(a):
        click('[data-act="' + a + '"]:visible')

    def item(k):
        click('tr[data-k="' + k + '"]')

    def count(n):
        actual = p.locator("#board tbody tr").count()
        assert actual == n, (n, actual)

    def has(q, s):
        assert s in p.inner_text(q), p.inner_text(q)

    def export(f):
        act("export")
        click('input[value="' + f + '"]')
        with p.expect_download() as ev:
            click("#submit")
        x = Path(work) / ("review." + f)
        ev.value.save_as(x)
        assert x.stat().st_size > 100
        return x.read_text("utf-8-sig")

    count(21)
    has("#panel", "−$1.00")
    assert not p.locator('[data-act="approve"]').count()
    act("source")
    has("#modal", "PO-8421")
    act("close")
    act("revision")
    has("#modal", "$43.00")
    click("#submit")
    has("#panel", "Ready for approval")
    has("#panel", "$0.00")
    act("approve")
    has("#panel", "Approved locally")
    p.reload()
    has("#panel", "Approved locally")
    click('[data-screen="1"]')
    count(29)
    click('[data-client="Linden"]')
    count(4)
    click('[data-screen="0"]')
    act("approve")
    act("undoRevision")
    click("#submit")
    has("#panel", "−$1.00")
    click('[data-screen="1"]')
    count(6)
    print("PASS  revised statement, no auto approval, save and reopen, restore original")
    click('[data-client="Aster"]')
    click('[data-screen="0"]')
    item("Aster/B102")
    act("approve")
    click('[data-screen="1"]')
    count(5)
    click('[data-client="Field"]')
    count(6)
    click('[data-client=""]')
    count(29)
    print(
        "PASS  two invoices removed by client and invoice ID, equivalent IDs elsewhere remain open"
    )
    click('[data-screen="0"]')
    item("Aster/B104")
    has("#panel", "Each invoice fits on its own")
    assert "Difference" not in p.inner_text("#panel")
    assert not p.locator('[data-act="approve"]').count()
    act("request")
    p.fill("#draft", "=2+2")
    click("#submit")
    item("Field/B104")
    has("#panel", "B105")
    click('[data-filter="Exception"]')
    count(5)
    for k in ["Linden/B103", "Field/B104", "Field/B105", "Forma/B104", "Aster/B104"]:
        item(k)
        assert not p.locator('[data-act="approve"]').count()
    print("PASS  all exceptions blocked, competing invoice candidates never summed")
    click('[data-client="Aster"]')
    p.fill("#query", "Cedar")
    count(1)
    report = json.loads(export("json"))
    assert report["scope"] == ["Aster"]
    assert len(report["review"]) == 4 and len(report["events"]) == 2
    assert {x["client"] for x in report["events"]} == {"Aster"}
    assert not any(name in str(report) for name in ["Linden", "Field", "Orbit", "Forma"])
    rows = list(csv.DictReader(io.StringIO(export("csv"))))
    assert len(rows) == 4 and all(row["Client"] == "Aster" for row in rows)
    assert rows[-1]["Note"] == "'=2+2"
    print("PASS  single-client CSV and JSON include all selected client rows only, formula escaped")
    click('[data-client=""]')
    click('[data-screen="2"]')
    count(6)
    click('[data-screen="0"]')
    act("guide")
    click('[data-act="reset"]')
    click("#submit")
    click('[data-screen="1"]')
    count(31)
    click('[data-screen="0"]')
    p.keyboard.press("ArrowDown")
    has("#panel", "Cedar")
    act("note")
    p.fill("#memo", "<img src=x onerror=alert(1)>")
    click("#submit")
    has("#panel", "<img")
    assert not p.locator("#panel img").count()
    print("PASS  activity history, reset, keyboard selection and inert note text")
    widths = [
        320,
        360,
        375,
        390,
        412,
        600,
        601,
        768,
        865,
        866,
        960,
        1020,
        1024,
        1100,
        1220,
        1221,
        1280,
        1366,
        1440,
        1920,
    ]
    for width in widths:
        p.set_viewport_size(dict(width=width, height=820))
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), width
        assert p.evaluate(
            "document.getElementById('board').scrollWidth<=document.getElementById('board').clientWidth+1"
        ), width
    p.set_viewport_size(dict(width=390, height=844))
    item("Linden/B103")
    has("#panel", "−$1.00")
    act("revision")
    click("#submit")
    act("approve")
    has("#panel", "Approved locally")
    act("back")
    act("menu")
    click('[data-client="Field"]')
    count(5)
    assert len(json.loads(export("json"))["review"]) == 5
    print("PASS  20 desktop/tablet/mobile widths, 390px mobile detail and export")
    act("back") if p.locator("body.inspect").count() else None
    p.set_viewport_size(dict(width=1280, height=720))
    click('[data-client=""]')
    item("Linden/B103")
    has("#panel", "Approved locally")
    act("user")
    p.fill("#identity", "A. Reviewer")
    click("#submit")
    act("note")
    p.fill("#memo", "Bank statement checked")
    click("#submit")
    has("#panel", "Approved by Demo reviewer")
    p.reload()
    rows = list(csv.DictReader(io.StringIO(export("csv"))))
    selected = next(r for r in rows if r["Client"] == "Linden" and r["Bank ID"] == "B103")
    assert selected["Approved by"] == "Demo reviewer"
    assert selected["Last action by"] == "A. Reviewer"
    assert selected["Difference cents"] == "0"
    assert selected["Fees cents"] == "4300"
    assert selected["Approved invoices"] == "INV-104|INV-105"
    amb = next(r for r in rows if r["Client"] == "Aster" and r["Bank ID"] == "B104")
    assert amb["Candidate invoices"] == "INV-106|INV-107"
    assert amb["Approved invoices"] == amb["Bank references"] == amb["Difference cents"] == ""
    report = json.loads(export("json"))
    assert report["revisions"]["Linden/B103"]["payout"]["fees"] == "4300"
    assert report["review"][11]["approval"]["who"] == "Demo reviewer"
    assert report["events"][-1]["approved"]
    assert report["events"][-1]["feesCents"] == "4300"
    click('[data-screen="2"]')
    has("#board", "Stripe net")
    p.fill("#query", "not-a-record")
    act("clear")
    has("#pageTitle", "Activity log")
    click('[data-screen="3"]')
    assert p.locator("#board tbody tr").nth(2).locator("td").all_inner_texts() == [
        "Linden",
        "QBO",
        "4",
        "3",
        "0",
        "1",
        "4",
        "0",
    ]
    click('[data-screen="0"]')
    act("user")
    p.fill("#identity", "Another Reviewer")
    click("#submit")
    act("approve")
    assert not json.loads(export("json"))["review"][11]["approval"]
    act("undoRevision")
    click("#submit")
    assert json.loads(export("json"))["events"][-1]["feesCents"] == "4200"
    print(
        "PASS  author after note, historical fees, reopening, candidate columns, client status, clearing log search"
    )
    item("Aster/B104")
    act("note")
    p.fill("#memo", "Call back on Friday.")
    click("#submit")
    act("request")
    click("#submit")
    has(".memo", "Call back")
    has(".memo", "Please confirm")
    print("PASS  adding an evidence request preserves the existing note")
    act("guide")
    click('[data-act="reset"]')
    click("#submit")
    for w, h in [
        (1280, 720),
        (1366, 768),
        (1024, 768),
        (900, 720),
        (1440, 900),
        (1500, 860),
        (1920, 1080),
    ]:
        p.set_viewport_size(dict(width=w, height=h))
        assert p.evaluate("""() => {
            const panel=document.querySelector('#panel').getBoundingClientRect();
            const btn=document.querySelector('.cta').getBoundingClientRect();
            const content=document.querySelector('.inside');
            return btn.bottom<=Math.min(panel.bottom,innerHeight)&&btn.top>=panel.top&&
                   content.scrollHeight<=content.clientHeight+1;
        }"""), (w, h)
    print(
        "PASS  initial credit calculation, exception and full primary action visible on seven desktop sizes"
    )
    p.evaluate("""() => localStorage.setItem(storageKey,JSON.stringify([{
       k:'Linden/B103',action:'Approve',who:'X',note:'',at:new Date().toISOString()
    }]))""")
    p.reload()
    has("#storage", "Saved session invalid")
    assert not p.locator('[data-act="approve"]').count()
    print("PASS  invalid approval history rejected")

    assert not errors, errors
    assert not requests, requests
    print("PASS  no page errors, no network requests")
    browser.close()
