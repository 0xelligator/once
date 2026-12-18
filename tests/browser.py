"""Offline end-to-end checks for the generated exhibit. Playwright + Chromium."""

import os
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from verify import verify

ROOT = Path(__file__).resolve().parents[1]

if not __debug__:
    raise RuntimeError("Run without -O")


def exercise(p):
    p.set_default_timeout(4000)
    p.goto((ROOT / "docs/index.html").as_uri())
    p.evaluate("document.fonts.ready")
    expect(p.locator("#gap")).to_have_text("$50.00")
    expect(p.locator("#totalIn")).to_have_text("$200.00")
    expect(p.locator("#totalOut")).to_have_text("$200.00")
    route = p.locator(".route").first
    route.focus()
    expect(p.locator("#trace")).to_contain_text("$50")
    p.keyboard.press("Tab")
    expect(p.locator("#trace")).to_contain_text("$50")
    p.locator("#change").focus()
    expect(p.locator("#legend")).to_be_visible()
    for group in ("12", "13", "23"):
        p.click(f'[data-pair="{group}"]')
        expect(p.locator("#gap")).to_have_text("$0.00")
    p.click('[data-pair="123"]')
    expect(p.locator("#gap")).to_have_text("$50.00")
    p.click("#change")
    expect(p.locator("#gap")).to_have_text("$0.00")
    p.click("#change")
    expect(p.locator("#gap")).to_have_text("$50.00")
    with tempfile.TemporaryDirectory() as work:
        for button, suffix in (("saveBook", "bundle"), ("saveProof", "audit")):
            with p.expect_download() as job:
                p.click("#" + button)
            destination = Path(work) / job.value.suggested_filename
            job.value.save_as(destination)
            assert destination.read_bytes() == (ROOT / f"examples/three.{suffix}").read_bytes()
    p.click("#load")
    p.set_input_files("#pick", [ROOT / f"examples/three/{c}.once" for c in "ABC"])
    expect(p.locator("#input")).to_have_value((ROOT / "examples/three.bundle").read_text())
    p.click("#submit")
    expect(p.locator("#why")).to_contain_text("1, 2, 3")
    p.click("#verify")
    audit = (ROOT / "examples/three.audit").read_text()
    p.fill("#input", audit)
    p.click("#submit")
    expect(p.locator("#feedback")).to_contain_text("Verified for A")
    p.fill("#input", audit.replace("pay B P1 5000", "pay B P1 4999", 1))
    p.click("#submit")
    expect(p.locator("#feedback")).to_contain_text("Omission leaves unpaid claims")
    p.keyboard.press("Escape")
    print("PASS  three files, every pair, extra link, audit exchange, forged omission")
    p.click("[data-case=overlap]")
    expect(p.locator("#gap")).to_have_text("$40.00")
    expect(p.locator("#drawing svg")).to_have_count(1)
    original = p.locator("#drawing svg").get_attribute("aria-label")
    p.click("#first")
    assert original != p.locator("#drawing svg").get_attribute("aria-label")
    expect(p.locator("#gap")).to_have_text("$40.00")
    p.click("#change")
    expect(p.locator("#gap")).to_have_text("$0.00")
    p.click("#change")
    expect(p.locator("#gap")).to_have_text("$40.00")
    p.select_option("#focus", "C")
    expect(p.locator("#plans")).to_be_hidden()
    p.select_option("#focus", "B")
    p.click("#proofView")
    p.click("#breakPlan")
    expect(p.locator("#reject")).to_contain_text("fingerprint still matches")
    p.click("#alter")
    expect(p.locator("#reject")).to_contain_text("Rejected")
    p.click("#proofView")
    with tempfile.TemporaryDirectory() as folder:
        paths = []
        for button in ["#saveBook", "#saveProof"]:
            with p.expect_download() as job:
                p.click(button)
            path = Path(folder) / job.value.suggested_filename
            job.value.save_as(path)
            paths.append(path)
        assert verify(*(f.read_bytes() for f in paths)) == ("B", 4000, 0, 4000)
    p.click("#verify")
    p.set_input_files("#pick", ROOT / "examples/overlap.proof")
    expect(p.locator("#input")).to_have_value(
        (ROOT / "examples/overlap.proof").read_text(encoding="ascii")
    )
    p.click("#submit")
    expect(p.locator("#feedback")).to_contain_text("Verified for B")
    original_proof = p.input_value("#input")
    p.fill("#input", original_proof.replace(" B 4000 ", " A 4000 "))
    p.click("#submit")
    expect(p.locator("#feedback")).to_contain_text("Wrong focus claim")
    p.fill("#input", original_proof.replace("4000 0 4000", "4000 0 3999"))
    p.click("#submit")
    expect(p.locator("#feedback")).to_contain_text("Rejected")
    p.keyboard.press("Escape")
    p.click("#load")
    p.fill("#input", "ONCE/1 fake USD 2\ncredit X 1\nclaim <bad> 10 X")
    p.click("#submit")
    expect(p.locator("#feedback")).to_contain_text("Rejected")
    p.fill("#input", "ONCE/1 fake USD 2\ncredit X 1\nclaim A 2 X X")
    p.click("#submit")
    expect(p.locator("#feedback")).to_contain_text("Rejected")
    p.set_input_files("#pick", ROOT / "examples/forced.once")
    expect(p.locator("#input")).to_have_value(
        (ROOT / "examples/forced.once").read_text(encoding="ascii")
    )
    p.click("#submit")
    expect(p.locator("#gap")).to_have_text("$80.00")
    expect(p.locator("#explain")).to_contain_text("$20 to $60")
    p.click("#edit")
    p.fill("#input", "ONCE/1 fake USD 2\ncredit X 1\nclaim A 9007199254740993 X")
    p.click("#submit")
    expect(p.locator("#gap")).to_have_text("$90,071,992,547,409.92")
    print(
        "PASS  allocation endpoints, evidence change, proof drill, file exchange, malformed inputs, integer precision"
    )
    p.click("[data-case=field]")
    expect(p.locator("#gap")).to_have_text("£882.00")
    p.click("#change")
    frame = p.frame_locator("#bookFrame")
    expect(frame.locator("#board tbody tr")).to_have_count(2)
    expect(frame.locator("#panel")).to_contain_text("B105")
    expect(frame.locator("[data-act=approve]")).to_have_count(0)
    p.click("#back")
    p.click("#ledger")
    expect(frame.locator("#board tbody tr")).to_have_count(21)
    frame.locator("[data-act=revision]").click()
    frame.locator("#submit").click()
    frame.locator("[data-act=approve]").click()
    expect(frame.locator("#panel")).to_contain_text("Approved locally")
    p.click("#back")
    p.click("[data-case=sepolia]")
    expect(p.locator("#gap")).to_have_text("0.01 test-USDC")
    p.click("#change")
    assert "0x102a1058bc3316d" in p.input_value("#input")
    p.click("#submit")
    print("PASS  invoice case, embedded ledger, approval, pinned test event details")
    for scenario in ["three", "overlap", "field", "sepolia", "custom"]:
        p.click("[data-case=" + scenario + "]")
        expect(p.locator("[data-case=" + scenario + "]")).to_have_attribute("aria-pressed", "true")
        for w in [
            320,
            360,
            375,
            390,
            412,
            480,
            620,
            640,
            641,
            768,
            800,
            801,
            920,
            980,
            1024,
            1110,
            1280,
            1366,
            1440,
            1920,
        ]:
            p.set_viewport_size(dict(width=w, height=820))
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (scenario, w)
    p.set_viewport_size(dict(width=390, height=844))
    p.click("[data-case=overlap]")
    p.click("#change")
    expect(p.locator("#gap")).to_have_text("$0.00")
    p.click("#ledger")
    frame.locator('tr[data-k="Linden/B103"]').click()
    expect(frame.locator("#panel")).to_be_visible()
    p.click("#back")
    print("PASS  5 cases × 20 viewport widths. Mobile exhibit and ledger navigated.")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    p = browser.new_page(viewport={"width": 1366, "height": 768}, offline=True)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda m: errors.append(m.text[:240]) if m.type == "error" else None)
    p.on(
        "request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None
    )
    exercise(p)
    assert not errors, errors
    print("PASS  no page errors, CSP violations or network requests")
    browser.close()
