/* Test the default UI and interactive states with the same production markup as Pages. */
const assert = require("node:assert/strict");
const { AxeBuilder } = require("@axe-core/playwright");
const { baseUrl, launch, localContext } = require("./browser_helpers.cjs");

async function audit(page, label) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const failures = violations.map(({ id, nodes }) => ({
    rule: id, element: nodes[0].target, reason: nodes[0].failureSummary,
  }));
  assert.deepEqual(failures, [], label + ": " + JSON.stringify(failures));
}

(async () => {
  const browser = await launch("chromium");
  let checks = 0;
  try {
    for (const route of ["/", "/zh_cn/", "/404.html"]) {
      for (const width of [320, 1440]) {
        const context = await localContext(browser, {
          viewport: { width, height: 850 }, reducedMotion: "reduce",
        });
        const page = await context.newPage();
        await page.goto(baseUrl + route);
        await page.evaluate(() => document.fonts.ready);
        await audit(page, route + " at " + width);
        ++checks;
        if (width === 320 && route !== "/404.html") {
          for (const selector of [".greedy-nav__toggle", ".lang-menu__trigger", "#seek .paper-image-link"]) {
            await page.locator(selector).click();
            await audit(page, route + " after opening " + selector);
            ++checks;
            await page.keyboard.press("Escape");
          }
        }
        await context.close();
      }
    }
    console.log("Accessibility passed", checks, "axe scans");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
