"""Screenshots for the README: python scripts/screenshots.py [base_url] [out_dir]. Needs Playwright and a running `next start`."""
import asyncio
import os
import sys

from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
OUT = sys.argv[2] if len(sys.argv) > 2 else "docs/screens"


async def main() -> None:
    async with async_playwright() as p:
        exe = os.environ.get("CHROME")
        b = await p.chromium.launch(**({"executable_path": exe} if exe else {}), args=["--no-sandbox"])
        page = await b.new_page(viewport={"width": 1360, "height": 1000}, reduced_motion="reduce")
        await page.goto(BASE, wait_until="networkidle")
        await page.get_by_text("Claims written before").wait_for()
        await page.wait_for_timeout(800)
        await page.locator("section").first.screenshot(path=f"{OUT}/policy-review.png")
        await page.locator("section").nth(1).screenshot(path=f"{OUT}/results.png")
        phone = await b.new_page(viewport={"width": 520, "height": 900}, reduced_motion="reduce")
        await phone.goto(f"{BASE}/employee", wait_until="networkidle")
        await phone.get_by_text("Can I spend this?").wait_for()
        await phone.get_by_text("Ground transport").click()
        await phone.get_by_label("Amount in euros").fill("120")
        await phone.wait_for_timeout(500)
        await phone.screenshot(path=f"{OUT}/employee-check.png")
        await phone.get_by_text("My payments").click()
        await phone.wait_for_timeout(500)
        await phone.screenshot(path=f"{OUT}/employee-payments.png")
        await b.close()


asyncio.run(main())
